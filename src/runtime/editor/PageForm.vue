<script setup lang="ts">

import { suggestSlug } from '../shared/addresses'
import { openPage, savePage } from './pages'
import { unsavedFields } from './state'
import { readInputs, createInputs, SKIPPED_TIME } from './inputs'

import {
  ref,
  watch,
  onMounted,
  useTemplateRef,
  onBeforeUnmount
} from 'vue'

import EditorButton from './EditorButton.vue'
import FieldControl from './FieldControl.vue'

import type { SaveError } from './content'
import type { PageCollection } from '../types'

/** Asks for what a new page needs. Only used when something of it can't be filled in on the page. */

const props = defineProps<{
  collection: PageCollection
}>()

const emit = defineEmits<{
  saved:  []
  cancel: []
}>()

const key        = Symbol( 'page' )
const form       = useTemplateRef<HTMLFormElement>( 'form' )
const inputs     = ref( createInputs( props.collection.fields ))
const isSaving   = ref( false )
const problems   = ref<Record<string, string>>({})
const mainReason = ref( '' )

async function save() {

  const { value, skipped } = readInputs( props.collection.fields, inputs.value )

  problems.value   = Object.fromEntries( skipped.map( field => [ field, SKIPPED_TIME ]))
  mainReason.value = ''

  if ( skipped.length )
    return

  isSaving.value = true

  try {

    // The address comes from the title, and can be changed until the page is published

    const page = await savePage( 'POST', { values: value, isHidden: true, collection: props.collection.name }, suggestSlug( String( inputs.value.title ?? '' )) || 'new' )

    // Going to the new page must not be stopped by this form

    unsavedFields.delete( key )
    emit( 'saved' )

    await openPage( page )

  }
  catch ( error ) {

    const reason = error as SaveError

    problems.value   = reason.problems ?? {}
    mainReason.value = Object.keys( problems.value ).length ? '' : reason.message

  }
  finally {

    isSaving.value = false

  }

}

watch( inputs, () => unsavedFields.add( key ), { deep: true, flush: 'sync' })

onMounted(() => form.value?.querySelector<HTMLElement>( 'input:not( [hidden] ), select, textarea, button' )?.focus({ preventScroll: true }))
onBeforeUnmount(() => unsavedFields.delete( key ))

</script>

<template>

  <form
    ref="form"
    class="alchemy-page-form"
    novalidate
    @submit.prevent="save"
    @keydown.esc.prevent.stop="emit( 'cancel' )"
  >

    <FieldControl
      v-for="field in collection.fields"
      :key="field.field"
      v-model="inputs[field.field]"
      :problem="problems[field.field]"
      :definition="field"
    />

    <p v-if="mainReason" role="alert">{{ mainReason }}</p>

    <div class="al-actions">

      <EditorButton @click="emit( 'cancel' )">Cancel</EditorButton>

      <EditorButton type="submit" look="main" :disabled="isSaving">Add</EditorButton>

    </div>

  </form>

</template>

<style scoped>

.alchemy-page-form {
  display: grid;
  gap: 10px;
  margin: 0;
}

p {
  margin: 0;
  color: var(--al-red);
  font-size: 12px;
}

.al-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}

</style>
