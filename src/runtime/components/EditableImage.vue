<script setup lang="ts" generic="T extends object, F extends FieldPath<T>, D extends FieldPath<T>">

import { isEditMode } from '../shared/mode'
import { trackShown } from '../shared/shown'
import { useRuntimeConfig } from '#imports'
import { getImageSize, getImageAddress } from '../shared/images'
import { isValue, getField, setField } from '../shared/fields'
import { watch, computed, useAttrs, shallowRef } from 'vue'

import {
  getSpot,
  getOriginal,
  getDocumentRef,
  isUntranslated,
  markTranslated
} from '../shared/translation'

import type { Component } from 'vue'
import type { FieldPath, FieldValue } from '../types'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  /** Document from `useEditableDocument` or `getEditableDocument`, or an item from `EditableList`. */
  doc:       T | null | undefined
  /** Path of the field with the image, such as `hero.photo`. */
  field:     F
  /** Path of the field that describes the image for people who can't see it. */
  altField?: D
}>()

const attrs     = useAttrs()
const editor    = shallowRef<Component>()
const { app }   = useRuntimeConfig()
const reference = computed(() => getSpot( props.doc ))

trackShown(() => reference.value, () => [ props.field, props.altField ?? [] ].flat().map( getFullField ))

const attributes = computed(() => {

  const source = read( props.field )

  if ( !source )
    return undefined

  // The size of an upload is known, unless the project sets its own

  const size = 'width' in attrs || 'height' in attrs ? {} : getImageSize( String( source ))
  const alt  = props.altField ? read( props.altField ) : attrs.alt

  return { ...size, src: getImageAddress( String( source ), app.baseURL ), alt: String( alt ?? '' ) }

})

function read( field: string ) {

  const value = getField( props.doc, field )

  return isValue( value ) ? value : undefined

}

/** Collects what the editor needs. While editing, a value from the main language is not a stored one. */

function describe( field: string ) {

  const value    = isUntranslated( props.doc, field ) ? undefined : read( field )
  const original = getOriginal( props.doc, field )

  return { value, field: getFullField( field ), original: value === undefined && isValue( original ) ? original : undefined }

}

/** An item of a list knows its place in the document. The field is then relative to the item. */

function getFullField( field: string ) {

  return reference.value?.path ? `${reference.value.path}.${field}` : field

}

/** Changes the document itself, so everything on the page that uses the image follows. */

function showSaved( fullField: string, saved: FieldValue | null ) {

  const field = [ props.field, props.altField ].find( item => item && getFullField( item ) === fullField )

  if ( !props.doc || !field )
    return

  setField( props.doc, field, saved )
  markTranslated( props.doc, field )

}

// Only the editor's bar turns edit mode on, so visitors never download the editor

watch( isEditMode, async isOn => {
  if ( isOn && !editor.value )
    editor.value = ( await import( '../editor/ImageEditor.vue' )).default
}, { immediate: true })

</script>

<template>

  <component
    :is="editor"
    v-if="editor && isEditMode && reference"
    v-bind="$attrs"
    :image="describe( field )"
    :reference="getDocumentRef( reference )"
    :attributes="attributes"
    :description="altField && describe( altField )"
    @saved="showSaved"
  />

  <img v-else-if="attributes" v-bind="{ ...$attrs, ...attributes }">

</template>
