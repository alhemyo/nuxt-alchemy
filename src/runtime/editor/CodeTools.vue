<script setup lang="ts">

import { ref, watch, computed } from 'vue'
import { getCode, removeCode, setCodeInfo } from './code-blocks'
import { getLanguage, getFileName, setLanguage, setFileName } from '../shared/code'

import EditorButton from './EditorButton.vue'

import type { Command, EditorState } from 'prosemirror-state'

const props = defineProps<{
  state: EditorState
  /** Changes the text, and brings the cursor back to it. */
  run:   ( command: Command ) => void
  /** Changes the text, and leaves the cursor where it is. */
  apply: ( command: Command ) => void
}>()

const info     = computed(() => String( getCode( props.state )?.attrs.info ?? '' ))
const name     = ref( '' )
const language = ref( '' )

watch( info, () => {

  name.value     = getFileName( info.value )
  language.value = getLanguage( info.value )

}, { immediate: true })

function save() {

  props.apply( setCodeInfo( setFileName( setLanguage( info.value, language.value ), name.value )))

}

function close() {

  save()
  props.run(() => true )

}

</script>

<template>

  <input
    v-model="language"
    type="text"
    class="alchemy-field al-is-language"
    aria-label="Language"
    placeholder="Language"
    autocapitalize="off"
    autocomplete="off"
    spellcheck="false"
    @blur="save"
    @keydown.enter.prevent.stop="close"
    @keydown.esc.prevent.stop="close"
  >

  <input
    v-model="name"
    type="text"
    class="alchemy-field"
    aria-label="File name"
    placeholder="File name"
    autocapitalize="off"
    autocomplete="off"
    spellcheck="false"
    @blur="save"
    @keydown.enter.prevent.stop="close"
    @keydown.esc.prevent.stop="close"
  >

  <EditorButton
    icon="bin"
    look="danger"
    label="Remove"
    @mousedown.prevent
    @click="run( removeCode )"
  />

</template>
