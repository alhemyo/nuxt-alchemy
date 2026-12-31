<script setup lang="ts">

import { isValue, getField, setField } from '../shared/fields'
import { getOriginal, isUntranslated, markTranslated } from '../shared/translation'

import FieldForm from './FieldForm.vue'

import type { PageNode, Rendered, FieldValue, DocumentRef, FieldDefinition } from '../types'

const props = defineProps<{
  /** Identifies the item in its list. */
  item:       string
  items:      unknown[]
  /** Only these. Without them, every field of the item. */
  fields?:    FieldDefinition[]
  reference:  DocumentRef
  definition: FieldDefinition
  /** In a popover, a link is one of several things in a row. */
  isOnPage?:  boolean
}>()

const emit = defineEmits<{
  close: []
}>()

/** Builds a path inside the list. Single values have no field name. */

function getPath( field: string ) {

  return field ? `${props.item}.${field}` : props.item

}

function getValue( field: string ) {

  const value = getField( props.items, getPath( field ))

  return isValue( value ) && !isUntranslated( getItem(), field ) ? value : undefined

}

/** Reads the value in the main language, as long as the item has none of its own. */

function getSource( field: string ) {

  const original = getOriginal( getItem(), field )

  return isValue( original ) && getValue( field ) === undefined ? original : undefined

}

function getItem() {

  return getField( props.items, props.item )

}

/** Changes the item in place, so the page follows. */

function showSaved( field: string, value: FieldValue | null, rendered?: PageNode ) {

  const item = getItem() as Rendered

  setField( props.items, getPath( field ), value )

  if ( rendered )
    item.$rendered = { ...item.$rendered, [field]: rendered }

  markTranslated( item, field )

}

</script>

<template>

  <div class="alchemy-item-fields">

    <FieldForm
      v-for="field in fields ?? definition.fields"
      :key="field.field"
      :field="`${definition.field}.${getPath( field.field )}`"
      :value="getValue( field.field )"
      :original="getSource( field.field )"
      :reference="reference"
      :definition="field"
      :is-on-page="isOnPage"
      @done="emit( 'close' )"
      @saved="( value, rendered ) => showSaved( field.field, value, rendered )"
    />

  </div>

</template>

<style scoped>

.alchemy-item-fields {
  display: grid;
  gap: 10px;
}

</style>
