<script setup lang="ts">

import { movePage } from './pages'
import { suggestSlug } from '../shared/addresses'
import { unsavedFields } from './state'
import { ref, useId, computed, onBeforeUnmount } from 'vue'

import EditorIcon from './EditorIcon.vue'
import EditorButton from './EditorButton.vue'

import type { PageInfo } from '../types'
import type { SaveError } from './content'

const props = defineProps<{
  page:      PageInfo
  /** The page of a whole folder has no last part to change. */
  canChange: boolean
}>()

const COPIED = 2000

const id       = useId()
const key      = Symbol( 'link' )
const current  = computed(() => props.page.newSlug ?? props.page.slug )
const slug     = ref( current.value )
const problem  = ref( '' )
const isCopied = ref( false )
const folder   = computed(() => props.page.path.slice( 0, props.page.path.lastIndexOf( '/' ) + 1 ))

/** Turns what is typed into an address right away. A hyphen at the end may be on its way to a word. */

function write( event: Event ) {

  const input = event.target as HTMLInputElement
  const typed = input.value

  slug.value  = suggestSlug( typed ) + ( /[a-z0-9а-ш][\s-]$/i.test( typed ) ? '-' : '' )
  input.value = slug.value

  unsavedFields.add( key )

}

async function save() {

  const chosen = suggestSlug( slug.value )

  problem.value = ''

  if ( !chosen || chosen === current.value )
    return reset()

  try {

    // Going to the new address must not be stopped by this field

    unsavedFields.delete( key )

    await movePage( props.page, chosen )

  }
  catch ( error ) {

    const { message, problems } = error as SaveError

    problem.value = problems.$slug ?? message
    unsavedFields.add( key )

  }

}

function reset() {

  slug.value    = current.value
  problem.value = ''
  unsavedFields.delete( key )

}

async function copy() {

  await navigator.clipboard.writeText( window.location.origin + window.location.pathname )

  isCopied.value = true
  setTimeout(() => isCopied.value = false, COPIED )

}

onBeforeUnmount(() => unsavedFields.delete( key ))

</script>

<template>

  <div class="alchemy-page-link">

    <template v-if="canChange">

      <label :for="id">Address</label>

      <div class="al-row">

        <span class="alchemy-field al-field" :class="{ 'al-is-invalid': problem }">

          <span>{{ folder }}</span>

          <input
            :id="id"
            type="text"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            :value="slug"
            :aria-invalid="Boolean( problem )"
            @blur="save"
            @input="write"
            @keydown.enter="event => ( event.target as HTMLElement ).blur()"
            @keydown.esc.prevent.stop="reset"
          >

        </span>

        <!-- Nobody else can open a page that isn't published -->

        <EditorButton
          v-if="!page.isNew"
          is-outlined
          :icon="isCopied ? 'check' : 'copy'"
          :label="isCopied ? 'Copied' : 'Copy link'"
          @click="copy"
        />

      </div>

      <p v-if="problem" role="alert">{{ problem }}</p>

      <small v-else-if="page.newSlug" class="al-note">Changes when you publish</small>

    </template>

    <template v-else>

      <small>Address</small>

      <div class="al-address">

        <span>{{ page.path }}</span>

        <span v-if="isCopied" class="al-copied" role="status"><EditorIcon name="check" :size="16" /> Copied</span>

        <EditorButton v-else icon="copy" label="Copy link" class="al-copy" @click="copy" />

      </div>

    </template>

  </div>

</template>

<style scoped>

.alchemy-page-link {
  display: grid;
  gap: 3px;
}

label,
small {
  margin: 0;
  padding: 0;
  color: var(--al-ink);
  font: 500 12px/16px system-ui, sans-serif;
}

.al-note {
  color: var(--al-help);
  font-weight: 400;
}

.al-row {
  display: flex;
  gap: 6px;
}

.al-field {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
}

.al-field:focus-within {
  outline: 2px solid #6d5ae6;
  outline-offset: 1px;
}

.al-field.al-is-invalid {
  border-color: var(--al-red);
}

.al-field span {
  flex: none;
  color: var(--al-help);
}

input {
  flex: 1;
  width: 0;
  min-width: 0;
  height: auto;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  outline: none;
  background: none;
  box-shadow: none;
  color: inherit;
  font: inherit;
}

p {
  margin: 0;
  color: var(--al-red);
  font: 400 12px/16px system-ui, sans-serif;
}

.al-address {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 28px;
}

.al-address > span:first-child {
  min-width: 0;
  overflow-wrap: anywhere;
}

.al-copy {
  height: 28px;
  margin-right: -5px;
}

.al-copied {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  color: var(--al-accent);
  font-size: 13px;
}

@media (max-width: 640px) {

  .al-address,
  .al-copy {
    min-height: var(--al-tap);
  }

}

</style>
