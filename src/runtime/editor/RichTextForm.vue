<script setup lang="ts">

import { nameSpot } from './spots'

import ChangeNote from './ChangeNote.vue'
import RichTextField from './RichTextField.vue'

import type { SavedText, DocumentRef, FieldDefinition } from '../types'

defineProps<{
  field:      string
  reference:  DocumentRef
  definition: FieldDefinition
}>()

const emit = defineEmits<{
  saved: [ text: SavedText ]
}>()

</script>

<template>

  <div class="alchemy-rich-text-form" v-bind="nameSpot( reference, field )">

    <span>{{ definition.label }}</span>

    <ChangeNote :field="field" :reference="reference" />

    <RichTextField
      is-inline
      class="alchemy-rich-text-box"
      :field="field"
      :label="definition.label"
      :reference="reference"
      @saved="text => emit( 'saved', text )"
    />

    <p v-if="definition.help">{{ definition.help }}</p>

  </div>

</template>

<style>

/* Not scoped, as the box belongs to the editor inside */

.alchemy-rich-text-form {
  position: relative;
  display: grid;
  gap: 3px;
  min-width: 0;
}

.alchemy-rich-text-form > span {
  margin: 0;
  color: var(--al-ink);
  font: 500 12px/16px system-ui, sans-serif;
}

.alchemy-rich-text-form > p {
  margin: 0;
  color: var(--al-help);
  font: 400 11px/15px system-ui, sans-serif;
}

.alchemy-rich-text.alchemy-rich-text-box {
  min-height: 72px;
  max-height: 240px;
  padding: 5px 8px;
  overflow-y: auto;
  border: 1px solid var(--al-field);
  border-radius: 6px;
  outline: none;
  background: var(--al-paper);
  color: var(--al-ink);
  font: 400 var(--al-text)/20px system-ui, sans-serif;
}

.alchemy-rich-text.alchemy-rich-text-box:focus {
  outline: 2px solid #6d5ae6;
  outline-offset: 1px;
}

.alchemy-rich-text.alchemy-rich-text-box[aria-invalid='true'] {
  border-color: var(--al-red);
}

.alchemy-rich-text-box > * {
  margin: 0 0 8px;
  color: inherit;
  font: inherit;
}

@media (max-width: 640px) {

  .alchemy-rich-text.alchemy-rich-text-box {
    font-size: var(--al-input);
  }

}

</style>
