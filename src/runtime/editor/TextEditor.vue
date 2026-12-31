<script setup lang="ts">

import { followTitle } from './pages'
import { nameSpot } from './spots'
import { usePencil } from './pencils'
import { getAddLabel } from './values'
import { saveField, offerRetry } from './content'
import { reportSave, unsavedFields } from './state'

import {
  ref,
  watch,
  computed,
  nextTick,
  onMounted,
  useTemplateRef,
  onBeforeUnmount
} from 'vue'

import FieldForm from './FieldForm.vue'
import EditorPopover from './EditorPopover.vue'

import type { FieldPart } from './values'
import type { FieldValue, DocumentRef, FieldDefinition } from '../types'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  as:         string
  /** Where the text leads, when it is a link or a button. */
  link?:      FieldPart
  field:      string
  value:      FieldValue | undefined
  original?:  FieldValue
  reference:  DocumentRef
  definition: FieldDefinition
}>()

const emit = defineEmits<{
  saved:  [ value: FieldValue | null ]
  linked: [ value: FieldValue | null ]
}>()

const key       = Symbol( 'field' )
const element   = useTemplateRef<HTMLElement>( 'element' )
const text      = computed(() => String( props.value ?? '' ))
const isLong    = computed(() => props.definition.kind === 'textarea' )
const isInvalid = ref( false )
const isLinking = ref( false )

usePencil( element )

/** What the page shows while nobody types: a missing translation is the original. */

const shown = computed(() => String( props.value ?? props.original ?? '' ))

/** Writes text into the element. Vue doesn't manage it, or a re-render would move the cursor. */

function showText( content: string ) {

  if ( element.value )
    element.value.textContent = content

}

/** Only `innerText` includes the line breaks a browser adds as elements. */

function readText() {

  return ( isLong.value ? element.value?.innerText : element.value?.textContent ) ?? ''

}

/** Makes room for a translation. The original stays behind it, as a hint. */

function handleFocus() {

  if ( props.original !== undefined && !isInvalid.value )
    showText( '' )

  // Another popover may still hold something to correct

  if ( props.link && !unsavedFields.size )
    isLinking.value = true

}

async function save() {

  const value = readText()

  if ( value === text.value ) {

    markStored()

    // With another window in front, the text still is the current one

    if ( document.activeElement !== element.value )
      showText( shown.value )

    return

  }

  await store( value )

}

async function store( value: string ) {

  unsavedFields.add( key )

  try {

    const saved = await saveField({ ...props.reference, field: props.field, value, previous: props.value ?? null })

    markStored()
    emit( 'saved', saved )

    if ( props.field === 'title' )
      followTitle( props.reference, String( saved ?? '' ))

    // The server may have cleaned the text, so show what was stored

    await nextTick()

    if ( document.activeElement !== element.value )
      showText( shown.value )

  }
  catch ( error ) {

    // Keep what was typed, so the editor can correct it. The message shows the reason.

    isInvalid.value = true
    offerRetry( error, () => store( value ))

  }

}

function markStored() {

  isInvalid.value = false
  unsavedFields.delete( key )

}

/** Leaving the field saves it. */

function finish() {

  isLinking.value = false
  element.value?.blur()

}

function cancel() {

  showText( text.value )
  markStored()
  reportSave( 'idle' )
  finish()

}

function handleEnter( event: KeyboardEvent ) {

  // In long text, Enter starts a new line

  if ( isLong.value && !event.metaKey && !event.ctrlKey )
    return

  event.preventDefault()
  finish()

}

onMounted(() => showText( shown.value ))
onBeforeUnmount(() => unsavedFields.delete( key ))

// The content may change elsewhere. Don't replace text while someone is typing or correcting it.

watch( shown, content => {

  if ( document.activeElement !== element.value && !isInvalid.value )
    showText( content )

})

</script>

<template>

  <component
    :is="as"
    v-bind="{ ...$attrs, ...nameSpot( reference, field, link?.field ) }"
    ref="element"
    class="alchemy-text alchemy-spot"
    role="textbox"
    contenteditable="plaintext-only"
    :class="{ 'al-is-long': isLong, 'alchemy-untranslated': original !== undefined }"
    :data-hint="original ?? getAddLabel( definition )"
    :aria-label="definition.label"
    :aria-description="original === undefined ? undefined : `Not translated yet. Original: ${original}`"
    :aria-invalid="isInvalid"
    :aria-multiline="isLong"
    @blur="save"
    @focus="handleFocus"
    @click.prevent.stop
    @keydown.esc.prevent="cancel"
    @keydown.enter="handleEnter"
  />

  <!-- Where it leads -->

  <EditorPopover
    v-if="isLinking && element && link"
    is-attached
    :label="link.definition.label"
    :anchor="element"
    @close="isLinking = false"
  >

    <FieldForm
      is-on-page
      :field="link.field"
      :value="link.value"
      :original="link.original"
      :reference="reference"
      :definition="link.definition"
      @saved="value => emit( 'linked', value )"
      @done="isLinking = false"
    />

  </EditorPopover>

</template>

<style scoped>

.alchemy-text {
  cursor: text;
}

.al-is-long {
  white-space: pre-wrap;
}

/* An empty field would otherwise be impossible to find and click */

.alchemy-text:empty::before {
  content: attr(data-hint);
  opacity: 0.5;
}

</style>
