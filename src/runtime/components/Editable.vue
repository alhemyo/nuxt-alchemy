<script setup lang="ts" generic="T extends object, F extends FieldPath<T>, L extends FieldPath<T>">

import { isEditMode } from '../shared/mode'
import { trackShown } from '../shared/shown'
import { isValue, getField, setField } from '../shared/fields'
import { watch, computed, shallowRef, defineAsyncComponent } from 'vue'

import {
  getSpot,
  getOriginal,
  getDocumentRef,
  isUntranslated,
  markTranslated
} from '../shared/translation'

import type { Component } from 'vue'
import type { PageNode, Rendered, FieldPath, PathValue, FieldValue } from '../types'

const props = withDefaults( defineProps<{
  /** HTML tag to render. */
  as?:        string
  /** Document from `useEditableDocument` or `getEditableDocument`, or an item from `EditableList`. */
  doc:        T | null | undefined
  /** Path of the field in the document, such as `hero.title`. Its type in the schema sets the control. */
  field:      F
  /** Path of the field that says where the text leads. Editors change both in one place. */
  linkField?: L
}>(), { as: 'span', linkField: undefined })

const slots = defineSlots<{
  /** Shows the value in another way, such as a formatted date. Not used while the field has no value. */
  default?: ( props: { value: NonNullable<PathValue<T, F>> }) => unknown
}>()

// Only loaded on pages that show Markdown

const ContentRenderer = defineAsyncComponent(() => import( '#alchemy/renderer' ))

const editor    = shallowRef<Component>()
const text      = computed(() => String( value.value ?? '' ))
const value     = computed(() => {
  const current = getField( props.doc, props.field )
  return isValue( current ) ? current as NonNullable<PathValue<T, F>> : undefined
})
const reference = computed(() => getSpot( props.doc ))

// An item of a list knows its place in the document. The field is then relative to the item.

const fullField = computed(() => getFullField( props.field ))

function getFullField( field: string ) {

  return reference.value?.path ? `${reference.value.path}.${field}` : field

}

// With a slot, only the value itself can be changed here. The link is then with what the page doesn't show, under Settings.

trackShown(() => reference.value, () => [ props.field, slots.default ? [] : props.linkField ?? [] ].flat().map( getFullField ))

// While editing, a value from the main language is something to translate, not the stored value

const stored   = computed(() => isUntranslated( props.doc, props.field ) ? undefined : value.value )
const original = computed(() => {
  const source = getOriginal( props.doc, props.field )
  return stored.value === undefined && isValue( source ) ? source : undefined
})

// The server turns Markdown into what visitors see

const rendered = computed(() => {
  const body = ( props.doc as Rendered | null | undefined )?.$rendered?.[props.field]
  return body && value.value !== undefined ? { body } : undefined
})

// Without this, the browser would show the line breaks of a long text as spaces

const attributes = computed(() => text.value.includes( '\n' ) ? { style: 'white-space: pre-line' } : {})

const link = computed(() => {

  const field = props.linkField

  if ( !field )
    return undefined

  const [ current, source ] = [ getField( props.doc, field ), getOriginal( props.doc, field ) ].map( item => isValue( item ) ? item : undefined )

  const own = isUntranslated( props.doc, field ) ? undefined : current

  return { value: own, field: getFullField( field ), original: own === undefined ? source : undefined }

})

function showLink( saved: FieldValue | null ) {

  if ( !props.doc || !props.linkField )
    return

  setField( props.doc, props.linkField, saved )
  markTranslated( props.doc, props.linkField )

}

/** Changes the document itself, so everything on the page that is calculated from it follows. */

function showSaved( saved: FieldValue | null, body?: PageNode ) {

  if ( !props.doc )
    return

  setField( props.doc, props.field, saved )

  if ( body )
    ( props.doc as Rendered ).$rendered = { ...( props.doc as Rendered ).$rendered, [props.field]: body }

  markTranslated( props.doc, props.field )

}

// Only the editor's bar turns edit mode on, so visitors never download the editor

watch( isEditMode, async isOn => {
  if ( isOn && !editor.value )
    editor.value = ( await import( '../editor/FieldEditor.vue' )).default
}, { immediate: true })

// Three things about the template. Without a value, visitors get nothing, not an empty tag. Plain text has its own branch, because a slot leaves comments in the HTML.
// And comments between the branches would, in development, make the server drop the element's class.

</script>

<template>

  <component
    :is="editor"
    v-if="editor && isEditMode && reference"
    :as="as"
    :link="link"
    :field="fullField"
    :value="stored"
    :original="original"
    :rendered="rendered"
    :reference="getDocumentRef( reference )"
    @saved="showSaved"
    @linked="showLink"
  >
    <template v-if="$slots.default" #default><slot v-if="value !== undefined" :value="value" /></template>
  </component>

  <component :is="as" v-else-if="value !== undefined && $slots.default"><slot :value="value" /></component>

  <ContentRenderer v-else-if="rendered" :tag="as" :value="rendered" />

  <component :is="as" v-else-if="value !== undefined" v-bind="attributes">{{ text }}</component>

</template>
