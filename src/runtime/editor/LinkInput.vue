<script setup lang="ts">

import { getFileName, getUploadedFile } from '../shared/files'
import { searchPages, loadSitePages, useLinkLocale } from './links'

import {
  ref,
  useId,
  watch,
  computed,
  nextTick,
  onMounted,
  shallowRef,
  useTemplateRef
} from 'vue'

import EditorIcon from './EditorIcon.vue'
import FileDialog from './FileDialog.vue'
import EditorButton from './EditorButton.vue'

import type { SitePage } from '../types'

defineProps<{
  id?:        string
  label?:     string
  /** Small, with a sign in front, to be one of several things in a row. */
  isChip?:    boolean
  isInvalid?: boolean
}>()

const emit = defineEmits<{
  /** A page was picked from the list, or a file. */
  choose: [ page: SitePage ]
}>()

const address = defineModel<string>({ required: true })

/** A list to scroll through helps nobody. Typing makes it shorter. */

const MAX_RESULTS = 30

const listId    = useId()
const pages     = shallowRef<SitePage[]>([])
const input     = useTemplateRef<HTMLInputElement>( 'input' )
const list      = useTemplateRef<HTMLElement>( 'list' )
const active    = ref( -1 )
const isFocused = ref( false )
const isTyping  = ref( false )
const hasFiles  = ref( false )

const getLocale = useLinkLocale()

/** The start of its address says nothing. */

const file = computed(() => getUploadedFile( address.value ))

const results = computed(() => searchPages( pages.value, address.value ).slice( 0, MAX_RESULTS ))
const isOpen  = computed(() => isFocused.value && results.value.length > 0 && ( isTyping.value || !address.value ))
const chosen  = computed(() => pages.value.find( page => page.path === address.value ))

function choose( page: SitePage ) {

  address.value  = page.path
  isTyping.value = false
  emit( 'choose', page )

}

function handleKey( event: KeyboardEvent ) {

  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]

  if ( step && isOpen.value ) {

    event.preventDefault()

    // One place more than there are results, where nothing is chosen

    const places = results.value.length + 1

    active.value = ( active.value + 1 + step + places ) % places - 1

    nextTick(() => list.value?.querySelector( '[aria-selected="true"]' )?.scrollIntoView({ block: 'nearest' }))

  }

  // Without a choice, the form around it gets the key

  if ( event.key === 'Enter' && isOpen.value && results.value[active.value] ) {

    event.preventDefault()
    event.stopPropagation()
    choose( results.value[active.value]! )

  }

}

watch( results, () => active.value = -1 )

onMounted( async () => {

  // Without the list, an address can still be typed

  pages.value = await loadSitePages( getLocale()).catch(() => [])

})

defineExpose({ focus: () => input.value?.focus() })

</script>

<template>

  <div class="alchemy-link" :class="{ 'al-is-chip': isChip }">

    <EditorIcon v-if="isChip" name="link" :size="16" />

    <input
      :id="id"
      ref="input"
      v-model="address"
      type="text"
      role="combobox"
      inputmode="url"
      class="alchemy-field"
      autocomplete="off"
      autocapitalize="off"
      spellcheck="false"
      aria-autocomplete="list"
      placeholder="Find a page or paste a link"
      :title="chosen?.title ?? ( file && getFileName( file ))"
      :aria-label="label"
      :aria-invalid="isInvalid"
      :aria-expanded="isOpen"
      :aria-controls="listId"
      :aria-activedescendant="isOpen && active >= 0 ? `${listId}-${active}` : undefined"
      @blur="isFocused = false"
      @focus="isFocused = true"
      @input="isTyping = true"
      @keydown="handleKey"
    >

    <EditorButton
      icon="file"
      class="al-files"
      label="Link to a file"
      aria-haspopup="dialog"
      @mousedown.prevent
      @click="hasFiles = true"
    />

    <FileDialog
      v-if="hasFiles"
      :path="file && address"
      @choose="path => choose({ path, title: getFileName( path ) })"
      @close="hasFiles = false"
    />

    <!-- The focus stays in the field, so choosing one doesn't leave it -->

    <ul
      v-show="isOpen"
      :id="listId"
      ref="list"
      role="listbox"
      aria-label="Pages"
      @mousedown.prevent
    >

      <li
        v-for="( page, index ) in results"
        :id="`${listId}-${index}`"
        :key="page.path"
        role="option"
        :aria-selected="index === active"
        @click="() => choose( page )"
      >

        <span>{{ page.title }}</span>

        <small>{{ page.path }}{{ page.isHidden ? ', hidden' : '' }}</small>

      </li>

    </ul>

  </div>

</template>

<style scoped>

.alchemy-link {
  position: relative;
  min-width: 0;
}

/* Inside the field, at its end */

.al-files {
  position: absolute;
  top: 0;
  right: 0;
}

.alchemy-field {
  width: 100%;
  padding-right: 36px;
}

ul {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 5;
  display: grid;
  width: 100%;
  min-width: 220px;
  max-height: 232px;
  margin: 0;
  padding: 3px;
  overflow-y: auto;
  border: 1px solid var(--al-pop);
  border-radius: 10px;
  background: var(--al-paper);
  box-shadow: 0 6px 20px rgb(28 26 39 / 12%);
  list-style: none;
}

li {
  display: grid;
  margin: 0;
  padding: 6px 9px;
  border-radius: 7px;
  color: var(--al-ink);
  font: 400 var(--al-text)/20px system-ui, sans-serif;
  overflow-wrap: anywhere;
  cursor: pointer;
}

li::before {
  content: none;
}

li:hover,
li[aria-selected='true'] {
  background: var(--al-hover);
}

small {
  color: var(--al-help);
  font-size: 12px;
  line-height: 16px;
}

/* ---- [ IN A ROW ] */

.al-is-chip {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 12px;
  color: var(--al-mute);
}

.al-is-chip .al-files {
  position: static;
  margin-right: -8px;
}

.al-is-chip .alchemy-field {
  width: 170px;
  padding: 4px 0;
  border: 0;
  outline: none;
  background: none;
  text-overflow: ellipsis;
}

.al-is-chip .alchemy-field:focus-visible {
  outline: none;
}

.al-is-chip .alchemy-field[aria-invalid='true'] {
  color: var(--al-red);
}

@media (max-width: 640px) {

  .al-is-chip {
    height: 44px;
  }

  .al-is-chip .alchemy-field {
    width: 130px;
  }

}

</style>
