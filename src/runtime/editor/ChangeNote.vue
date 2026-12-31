<script setup lang="ts">

import { computed } from 'vue'

import {
  holdNote,
  lastChange,
  isNoteShown,
  releaseNote,
  toggleChange
} from './undo'

import EditorIcon from './EditorIcon.vue'

import type { DocumentRef } from '../types'

/** Offers to undo a change right after it, beside the name of its field. */

const props = defineProps<{
  field:           string
  reference:       DocumentRef
  /** A switch is where this would be, so it goes to its left. */
  isBesideSwitch?: boolean
}>()

const change = computed(() => {

  const { id, collection } = props.reference
  const current = isNoteShown.value ? lastChange.value : undefined

  return current?.field === props.field && current.reference.id === id && current.reference.collection === collection ? current : undefined

})

</script>

<template>

  <span
    v-if="change"
    class="alchemy-change-note"
    :class="{ 'al-is-beside-switch': isBesideSwitch }"
    role="status"
    @pointerenter="holdNote"
    @pointerleave="releaseNote"
  >

    {{ change.isUndone ? 'Undone' : 'Saved' }}

    <button type="button" @mousedown.prevent @click.prevent="toggleChange">

      <EditorIcon :name="change.isUndone ? 'redo' : 'undo'" :size="13" />

      {{ change.isUndone ? 'Redo' : 'Undo' }}

    </button>

  </span>

</template>

<style scoped>

.alchemy-change-note {
  position: absolute;
  top: -6px;
  right: -6px;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 2px;
  color: var(--al-help);
  font: 400 12px/1 system-ui, sans-serif;
  white-space: nowrap;
  animation: alchemy-note 0.18s ease-out;
}

.al-is-beside-switch {
  top: -2px;
  right: 40px;
}

@keyframes alchemy-note {

  from {
    opacity: 0;
    transform: translateY(4px);
  }

}

button {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: 24px;
  min-height: 0;
  margin: 0;
  padding: 0 6px;
  border: 0;
  border-radius: 6px;
  background: none;
  box-shadow: none;
  color: var(--al-accent);
  font: 600 12px/1 system-ui, sans-serif;
  letter-spacing: normal;
  text-transform: none;
  cursor: pointer;
}

button:hover {
  background: var(--al-hover);
}

button:focus-visible {
  outline: 2px solid #6d5ae6;
}

@media (max-width: 640px) {

  .alchemy-change-note {
    top: -14px;
  }

  .al-is-beside-switch {
    top: -12px;
  }

  button {
    height: 44px;
  }

}

@media (prefers-reduced-motion: reduce) {

  .alchemy-change-note {
    animation: none;
  }

}

</style>
