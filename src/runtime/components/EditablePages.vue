<script setup lang="ts" generic="T extends ListedPage">

import { isEditMode } from '../shared/mode'
import { watch, computed, shallowRef } from 'vue'

import type { Component } from 'vue'
import type { ListedPage, EditableName } from '../types'

const props = withDefaults( defineProps<{
  /** HTML tag around the list. */
  as?:        string
  /** What `useEditableDocuments` returned, or a list of your own that keeps `path`, `published` and `$alchemy`. */
  items:      T[] | null | undefined
  /** Shows the button that adds a page. Turn it off when a page shows several lists of the same collection. */
  canAdd?:    boolean
  /** HTML tag around each page. */
  itemAs?:    string
  /** Classes for each page. */
  itemClass?: unknown
  /** Name of the collection, the same one `useEditableDocuments` got. */
  collection: EditableName
}>(), { as: 'div', canAdd: true, itemAs: 'div', itemClass: undefined })

defineSlots<{
  /** Shows one page, such as its title with a link to it. Pass it to `Editable` as `doc` to edit its fields. */
  default: ( props: { item: T, index: number }) => unknown
}>()

const editor = shallowRef<Component>()
const pages  = computed(() => props.items ?? [] )

function getKey({ id, path, $alchemy }: ListedPage ) {

  return $alchemy?.id ?? id ?? path

}

// Only the editor's bar turns edit mode on, so visitors never download the editor

watch( isEditMode, async isOn => {
  if ( isOn && !editor.value )
    editor.value = ( await import( '../editor/PagesEditor.vue' )).default
}, { immediate: true })

// Without pages, visitors get nothing. Comments in the template would, in development, make the server
// drop the element's class.

</script>

<template>

  <component
    :is="editor"
    v-if="editor && isEditMode"
    :as="as"
    :items="pages"
    :can-add="canAdd"
    :item-as="itemAs"
    :item-class="itemClass"
    :collection="collection"
  >
    <template #default="{ item, index }"><slot :item="item" :index="index" /></template>
  </component>

  <component :is="as" v-else-if="pages.length">
    <component :is="itemAs" v-for="( item, index ) in pages" :key="getKey( item )" :class="itemClass"><slot :item="item" :index="index" /></component>
  </component>

</template>
