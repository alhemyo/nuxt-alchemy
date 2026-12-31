<script setup lang="ts" generic="T extends object, F extends ListPath<T>">

import { isEditMode } from '../shared/mode'
import { trackShown } from '../shared/shown'
import { getField, setField } from '../shared/fields'
import { watch, computed, shallowRef } from 'vue'

import {
  getSpot,
  getOriginal,
  getDocumentRef,
  isUntranslated,
  markTranslated
} from '../shared/translation'

import type { Component } from 'vue'
import type { ListItem, ListPath } from '../types'

const props = withDefaults( defineProps<{
  /** HTML tag around the list. */
  as?:        string
  /** Document from `useEditableDocument` or `getEditableDocument`. */
  doc:        T | null | undefined
  /** Path of the list in the document, such as `faq`. */
  field:      F
  /** HTML tag around each item. */
  itemAs?:    string
  /** Classes for each item. */
  itemClass?: unknown
}>(), { as: 'div', itemAs: 'div', itemClass: undefined })

defineSlots<{
  /** Shows one item. Pass it to `Editable` as `doc` to edit its fields. */
  default: ( props: { item: ListItem<T, F>, index: number }) => unknown
}>()

const editor    = shallowRef<Component>()
const reference = computed(() => getSpot( props.doc ))

trackShown(() => reference.value, () => [ props.field ])

const items = computed(() => {
  const list = getField( props.doc, props.field )
  return ( Array.isArray( list ) ? list : []) as ListItem<T, F>[]
})

// While editing, an untranslated list of single values is empty, with the main language to translate from

const stored    = computed(() => isUntranslated( props.doc, props.field ) ? [] : items.value )
const originals = computed(() => {
  const list = getOriginal( props.doc, props.field )
  return Array.isArray( list ) ? list as unknown[] : []
})

/** Keeps an item's element when the list changes, so nothing in it starts over. */

function getKey( item: unknown, index: number ) {

  return ( item as { id?: string } | null )?.id ?? index

}

function showSaved( saved: unknown[] ) {

  if ( !props.doc )
    return

  setField( props.doc, props.field, saved )
  markTranslated( props.doc, props.field )

}

// Only the editor's bar turns edit mode on, so visitors never download the editor

watch( isEditMode, async isOn => {
  if ( isOn && !editor.value )
    editor.value = ( await import( '../editor/ListEditor.vue' )).default
}, { immediate: true })

// Without items, visitors get nothing. Comments in the template would, in development, make the server
// drop the element's class.

</script>

<template>

  <component
    :is="editor"
    v-if="editor && isEditMode && reference"
    :as="as"
    :field="field"
    :items="stored"
    :item-as="itemAs"
    :originals="originals"
    :reference="getDocumentRef( reference )"
    :item-class="itemClass"
    :is-translation="reference.original !== undefined"
    @saved="showSaved"
  >
    <template #default="{ item, index }"><slot :item="item" :index="index" /></template>
  </component>

  <component :is="as" v-else-if="items.length">
    <component :is="itemAs" v-for="( item, index ) in items" :key="getKey( item, index )" :class="itemClass"><slot :item="item" :index="index" /></component>
  </component>

</template>
