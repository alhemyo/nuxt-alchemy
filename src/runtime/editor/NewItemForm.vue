<script setup lang="ts">

import { SaveError } from './content'
import { unsavedFields } from './state'
import { readInputs, createInputs, SKIPPED_TIME } from './inputs'

import {
  ref,
  watch,
  computed,
  onMounted,
  useTemplateRef,
  onBeforeUnmount
} from 'vue'

import EditorButton from './EditorButton.vue'
import FieldControl from './FieldControl.vue'

import type { FieldDefinition } from '../types'

const props = defineProps<{
  /** Saves the item. Throws when the server refuses it. */
  add:        ( value: unknown ) => Promise<void>
  definition: FieldDefinition
}>()

const emit = defineEmits<{
  close: []
}>()

const key        = Symbol( 'item' )
const form       = useTemplateRef<HTMLFormElement>( 'form' )
const fields     = computed(() => props.definition.fields ?? [])
const inputs     = ref( createInputs( fields.value ))
const isSaving   = ref( false )
const problems   = ref<Record<string, string>>({})
const mainReason = ref( '' )

async function save() {

  const { value, skipped } = readInputs( fields.value, inputs.value )

  problems.value   = Object.fromEntries( skipped.map( field => [ field, SKIPPED_TIME ]))
  mainReason.value = ''

  if ( skipped.length )
    return

  isSaving.value = true

  try {

    await props.add( value )

    unsavedFields.delete( key )
    emit( 'close' )

  }
  catch ( error ) {

    const reason = error as SaveError

    problems.value   = reason.problems
    mainReason.value = Object.keys( reason.problems ).length ? '' : reason.message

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
    class="alchemy-new-item"
    novalidate
    @submit.prevent="save"
    @keydown.esc.prevent.stop="emit( 'close' )"
  >

    <FieldControl
      v-for="field in fields"
      :key="field.field"
      v-model="inputs[field.field]"
      :problem="problems[field.field]"
      :definition="field"
      :is-optional="field.canRemove"
    />

    <p v-if="mainReason" role="alert">{{ mainReason }}</p>

    <div class="al-actions">

      <EditorButton @click="emit( 'close' )">Cancel</EditorButton>

      <EditorButton type="submit" look="main" :disabled="isSaving">Add</EditorButton>

    </div>

  </form>

</template>

<style scoped>

.alchemy-new-item {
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
