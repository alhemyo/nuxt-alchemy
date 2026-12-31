<script setup lang="ts">

import { listTimeZones, ownTimeZone, searchTimeZones, describeTimeZone } from './time-zone'

import {
  ref,
  useId,
  watch,
  computed,
  nextTick,
  useTemplateRef
} from 'vue'

defineProps<{
  id?:        string
  label:      string
  isInvalid?: boolean
}>()

const emit = defineEmits<{
  /** One was picked from the list. */
  choose: []
}>()

const zone = defineModel<string>({ required: true })

const options = listTimeZones()
const listId  = useId()
const list    = useTemplateRef<HTMLElement>( 'list' )
const choices = useTemplateRef<HTMLElement>( 'choices' )
const words   = ref( '' )
const active  = ref( 0 )
const isOpen  = ref( false )

const results = computed(() => searchTimeZones( options, words.value ))

/** While someone looks for one, the field has their words. */

const shown = computed(() => isOpen.value ? words.value : zone.value && describeTimeZone( zone.value ).name )
const hint  = computed(() => isOpen.value ? 'Find a city' : `${describeTimeZone( ownTimeZone ).name}, as on this computer` )

function open() {

  if ( isOpen.value )
    return

  words.value  = ''
  isOpen.value = true
  active.value = Math.max( 0, results.value.findIndex( option => option.id === ( zone.value || ownTimeZone )))

  showActive( 'center' )

}

function choose( id: string | undefined ) {

  if ( !id )
    return

  zone.value   = id
  isOpen.value = false
  emit( 'choose' )

}

function type( event: Event ) {

  open()
  words.value = ( event.target as HTMLInputElement ).value

}

function handleKey( event: KeyboardEvent ) {

  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]

  if ( step ) {

    event.preventDefault()

    if ( !isOpen.value )
      return open()

    active.value = ( active.value + step + results.value.length ) % ( results.value.length || 1 )
    showActive( 'nearest' )

  }

  // While the list is closed, the form around it gets these

  if ( event.key === 'Enter' && isOpen.value ) {

    event.preventDefault()
    event.stopPropagation()
    choose( results.value[active.value]?.id )

  }

  if ( event.key === 'Escape' && isOpen.value ) {

    event.preventDefault()
    event.stopPropagation()
    isOpen.value = false

  }

}

/** Scrolls the list to the active one. The first time, the list itself may be below the end of the panel. */

async function showActive( block: 'center' | 'nearest' ) {

  await nextTick()
  list.value?.querySelector( '[aria-selected="true"]' )?.scrollIntoView({ block })
  choices.value?.scrollIntoView({ block: 'nearest' })

}

watch( words, () => { active.value = 0 }, { flush: 'sync' })

</script>

<template>

  <div class="alchemy-zone">

    <input
      :id="id"
      type="text"
      role="combobox"
      class="alchemy-field"
      autocomplete="off"
      spellcheck="false"
      aria-autocomplete="list"
      :value="shown"
      :aria-label="label"
      :placeholder="hint"
      :aria-invalid="isInvalid"
      :aria-expanded="isOpen"
      :aria-controls="listId"
      :aria-activedescendant="isOpen && results.length ? `${listId}-${active}` : undefined"
      @blur="isOpen = false"
      @click="open"
      @input="type"
      @keydown="handleKey"
    >

    <!-- The focus stays in the field, so choosing one doesn't leave it -->

    <div v-if="isOpen" ref="choices" class="al-choices" @mousedown.prevent>

      <ul :id="listId" ref="list" role="listbox" aria-label="Time zones">

        <li
          v-for="( option, index ) in results"
          :id="`${listId}-${index}`"
          :key="option.id"
          role="option"
          :aria-selected="index === active"
          @click="() => choose( option.id )"
        >

          <span>{{ option.name }}</span>

          <small>{{ option.region }}</small>

        </li>

      </ul>

      <p v-if="!results.length">Nothing found. Try a larger city nearby.</p>

      <p v-else-if="zone">Times on the site are converted to the one you choose.</p>

    </div>

  </div>

</template>

<style scoped>

.alchemy-zone {
  position: relative;
  min-width: 0;
}

.alchemy-field {
  width: 100%;
  text-overflow: ellipsis;
}

.al-choices {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 5;
  width: 100%;
  min-width: 220px;
  overflow: hidden;
  border: 1px solid var(--al-pop);
  border-radius: 10px;
  background: var(--al-paper);
  box-shadow: 0 6px 20px rgb(28 26 39 / 12%);
}

ul {
  max-height: 232px;
  margin: 0;
  padding: 3px;
  overflow-y: auto;
  list-style: none;
}

ul:empty {
  display: none;
}

li {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin: 0;
  padding: 6px 9px;
  border-radius: 7px;
  color: var(--al-ink);
  font: 400 var(--al-text)/20px system-ui, sans-serif;
  cursor: pointer;
}

li::before {
  content: none;
}

li:hover,
li[aria-selected='true'] {
  background: var(--al-hover);
}

small,
p {
  color: var(--al-help);
  font: 400 12px/16px system-ui, sans-serif;
}

small {
  text-align: right;
}

p {
  margin: 0;
  padding: 8px 12px;
}

ul:not(:empty) + p {
  border-top: 1px solid var(--al-pop);
}

</style>
