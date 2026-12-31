<script setup lang="ts">

import { isEditMode } from '../shared/mode'
import { trackShown } from '../shared/shown'
import { watch, computed, shallowRef } from 'vue'
import { getSpot, getDocumentRef } from '../shared/translation'

import ContentRenderer from '#alchemy/renderer'

import type { Component } from 'vue'
import type { SavedText } from '../types'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  /** Markdown page from `useEditableDocument` or `getEditableDocument`. */
  doc: object | null | undefined
}>()

const editor    = shallowRef<Component>()
const reference = computed(() => getSpot( props.doc ))

trackShown(() => reference.value, () => [ 'body' ])

/** Changes the document itself, so the page shows the new text after editing. */

function showSaved({ rendered }: SavedText ) {

  if ( props.doc )
    Object.assign( props.doc, { body: rendered })

}

// Only the editor's bar turns edit mode on, so visitors never download the editor

watch( isEditMode, async isOn => {
  if ( isOn && !editor.value )
    editor.value = ( await import( '../editor/RichTextField.vue' )).default
}, { immediate: true })

</script>

<template>

  <component
    :is="editor"
    v-if="doc && editor && isEditMode && reference"
    v-bind="$attrs"
    field="body"
    label="Text of the page"
    :shown="doc"
    :reference="getDocumentRef( reference )"
    @saved="showSaved"
  />

  <ContentRenderer v-else-if="doc" v-bind="$attrs" :value="doc" />

</template>
