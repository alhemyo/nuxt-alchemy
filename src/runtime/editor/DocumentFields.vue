<script setup lang="ts">

import { isValue, getField, setField } from '../shared/fields'

import {
  getOriginal,
  isGenerated,
  getDocumentRef,
  isUntranslated,
  markTranslated
} from '../shared/translation'

import ListForm from './ListForm.vue'
import FieldForm from './FieldForm.vue'

import type { FieldValue, FieldDefinition, EditableDocument } from '../types'

const props = defineProps<{
  fields:   FieldDefinition[]
  /** Loaded for editors, so it has a reference. Changes when something is saved. */
  document: EditableDocument<Record<string, unknown>>
  /** Finds what is used while a field is empty. */
  suggest?: ( field: string ) => string | undefined
}>()

function getValue( field: string ) {

  const value = getField( props.document, field )

  return isValue( value ) && !isUntranslated( props.document, field ) && !isGenerated( props.document, field ) ? value : undefined

}

/** Reads the value in the main language, as long as this one isn't translated. */

function getSource( field: string ) {

  const original = getOriginal( props.document, field )

  return isValue( original ) && getValue( field ) === undefined ? original : undefined

}

function getOriginals( field: string ) {

  const originals = getOriginal( props.document, field )

  return Array.isArray( originals ) ? originals as unknown[] : []

}

function getItems( field: string ) {

  const items = isUntranslated( props.document, field ) ? [] : getField( props.document, field )

  return Array.isArray( items ) ? items as unknown[] : []

}

function showSaved( field: string, value: FieldValue | null | unknown[] ) {

  setField( props.document, field, value )
  markTranslated( props.document, field )

}

</script>

<template>

  <template v-for="definition in fields" :key="definition.field">

    <ListForm
      v-if="definition.kind === 'list'"
      :items="getItems( definition.field )"
      :originals="getOriginals( definition.field )"
      :reference="getDocumentRef( document.$alchemy! )"
      :definition="definition"
      :is-translation="document.$alchemy?.original !== undefined"
      @saved="items => showSaved( definition.field, items )"
    />

    <FieldForm
      v-else
      :field="definition.field"
      :value="getValue( definition.field )"
      :original="getSource( definition.field )"
      :reference="getDocumentRef( document.$alchemy! )"
      :definition="definition"
      :suggestion="suggest?.( definition.field )"
      @saved="value => showSaved( definition.field, value )"
    />

  </template>

</template>
