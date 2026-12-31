<script setup lang="ts">

import { getInput, readInput, SKIPPED_TIME } from './inputs'
import { reportSave, runPending, unsavedFields } from './state'
import { nameSpot } from './spots'
import { followTitle } from './pages'
import { provideLinkLocale } from './links'
import { saveField, reportProblem } from './content'

import {
  ref,
  watch,
  computed,
  nextTick,
  onMounted,
  useTemplateRef,
  onBeforeUnmount
} from 'vue'

import ChangeNote from './ChangeNote.vue'
import EditorButton from './EditorButton.vue'
import FieldControl from './FieldControl.vue'
import RichTextForm from './RichTextForm.vue'

import type { PageNode, FieldValue, DocumentRef, FieldDefinition } from '../types'

// Without a default, Vue would turn a missing value into "off"

const props = withDefaults( defineProps<{
  /** Path of the field in its document. In a list, it includes the item's id. */
  field:      string
  value:      FieldValue | undefined
  original?:  FieldValue
  reference:  DocumentRef
  isFocused?: boolean
  definition: FieldDefinition
  /** In a popover on the page, dates and choices are there to click on. */
  isOnPage?:   boolean
  /** What is used while the field is empty. */
  suggestion?: string
}>(), { original: undefined, suggestion: undefined })

const emit = defineEmits<{
  saved:  [ value: FieldValue | null, rendered?: PageNode ]
  /** Enter was pressed, or Esc. */
  done:  []
}>()

provideLinkLocale(() => props.reference.collection )

const key      = Symbol( 'field' )
const form     = useTemplateRef<HTMLFormElement>( 'form' )
const stored   = computed(() => getInput( props.definition, props.value ))
const input    = ref( stored.value )
const problem  = ref( '' )
const isSaving = ref( false )

/** Text is removed by emptying it, a switch by turning it off, and a picture or file with its own button. The rest needs one. */

const canRemove = computed(() => {

  const { kind } = props.definition

  return Boolean( props.definition.canRemove ) && props.value !== undefined && props.isOnPage && ![ 'file', 'link', 'image', 'switch' ].includes( kind )

})

const hasChanged = computed(() => input.value !== stored.value )

/** Leaving a field saves it, and so does choosing something. */

async function save() {

  if ( !hasChanged.value || isSaving.value )
    return

  // A rich text has a form of its own

  const value = readInput( props.definition, input.value ) as FieldValue | undefined

  if ( value === undefined )
    problem.value = SKIPPED_TIME
  else
    await store( value )

}

/** Enter saves too, and closes what is around the form. */

async function finish() {

  await save()

  if ( !problem.value )
    emit( 'done' )

}

function handleFocusOut({ relatedTarget }: FocusEvent ) {

  if ( !form.value?.contains( relatedTarget as Node | null ))
    save()

}

/**
 * Sends a value to the server. Null removes the current one.
 *
 * Others wait until this field knows that it is saved, not only until the server does.
 */

function store( value: FieldValue | null ) {

  return runPending(() => send( value ))

}

async function send( value: FieldValue | null ) {

  const sent = input.value

  isSaving.value = true
  problem.value  = ''

  try {

    const saved = await saveField({ ...props.reference, field: props.field, value, previous: props.value ?? null })

    emit( 'saved', saved )

    if ( props.field === 'title' )
      followTitle( props.reference, String( saved ?? '' ))

    // The server may have cleaned the value, so continue with what was stored

    await nextTick()

    if ( input.value === sent )
      input.value = stored.value

    if ( !hasChanged.value )
      markStored()

  }
  catch ( error ) {

    problem.value = ( error as Error ).message
    reportProblem( error, () => store( value ))

  }
  finally {

    isSaving.value = false

  }

  // Someone went on meanwhile, such as by turning a switch back

  if ( !problem.value && input.value !== sent )
    await save()

}

function cancel() {

  input.value   = stored.value
  problem.value = ''
  reportSave( 'idle' )
  emit( 'done' )

}

function markStored() {

  unsavedFields.delete( key )

}

// Right away, so a click elsewhere can't close the form and lose the change

watch( hasChanged, isChanged => {

  if ( isChanged )
    unsavedFields.add( key )
  else
    markStored()

}, { flush: 'sync' })

// The stored value may change elsewhere. Someone's unfinished change stays.

watch( stored, ( value, previous ) => {

  if ( input.value === previous )
    input.value = value

})

onMounted(() => {

  if ( props.isFocused )
    form.value?.querySelector<HTMLElement>( 'input:not( [hidden] ), select, textarea, [aria-pressed="true"], button' )?.focus({ preventScroll: true })

})

onBeforeUnmount( markStored )

</script>

<template>

  <!-- The server checks every rule, so its messages are used instead of the browser's -->

  <RichTextForm
    v-if="definition.kind === 'markdown'"
    :field="field"
    :reference="reference"
    :definition="definition"
    @saved="text => emit( 'saved', text.value, text.rendered )"
  />

  <form
    v-else
    v-bind="isOnPage ? {} : nameSpot( reference, field )"
    ref="form"
    class="alchemy-form"
    novalidate
    @submit.prevent="finish"
    @focusout="handleFocusOut"
    @keydown.esc.prevent.stop="cancel"
  >

    <FieldControl
      v-model="input"
      :problem="problem"
      :original="original"
      :definition="definition"
      :is-on-page="isOnPage"
      :suggestion="suggestion"
      @commit="save"
    />

    <!-- On the page, it is beside the value itself -->

    <ChangeNote v-if="!isOnPage" :field="field" :reference="reference" :is-beside-switch="definition.kind === 'switch'" />

    <EditorButton
      v-if="canRemove"
      class="al-remove"
      icon="bin"
      look="danger"
      :disabled="isSaving"
      :aria-label="`Remove ${definition.label}`"
      @click="() => store( null )"
    >
      Remove
    </EditorButton>

  </form>

</template>

<style scoped>

.alchemy-form {
  position: relative;
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
}

.al-remove {
  justify-self: start;
}

</style>
