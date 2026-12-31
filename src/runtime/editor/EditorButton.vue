<script setup lang="ts">

import EditorIcon from './EditorIcon.vue'

import type { IconName } from './icons'

/** A button with words, with an icon, or with both. Without words, the label is its tooltip. */

defineProps<{
  icon?:  IconName
  look?:  'main' | 'accent' | 'danger'
  label?: string
  /** Shows its edges, so it lines up with the inputs around it, also while the mouse is over it. */
  isOutlined?: boolean
}>()

const slots = defineSlots<{
  default?: () => unknown
}>()

</script>

<template>

  <button
    type="button"
    class="alchemy-button"
    :class="[ look && `al-${look}`, { 'al-is-icon': !slots.default, 'al-is-outlined': isOutlined }]"
    :title="label"
    :aria-label="label"
  >

    <EditorIcon v-if="icon" :name="icon" />

    <slot />

  </button>

</template>

<style scoped>

.alchemy-button {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: auto;
  min-width: 0;
  height: 32px;
  min-height: 0;
  margin: 0;
  padding: 0 12px;
  border: 0;
  border-radius: 8px;
  background: none;
  box-shadow: none;
  color: var(--al-ink);
  font: 400 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
  text-transform: none;
  white-space: nowrap;
  cursor: pointer;
}

.al-is-icon {
  width: 32px;
  padding: 0;
}

.al-is-outlined:not(.al-is-icon) {
  padding: 0 11px;
}

.al-is-outlined {
  border: 1px solid var(--al-field);
  border-radius: 6px;
}

.alchemy-button:hover:not(:disabled) {
  background: var(--al-hover);
}

.alchemy-button:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: -2px;
}

.alchemy-button:disabled {
  opacity: 0.4;
  cursor: default;
}

.al-accent {
  color: var(--al-accent);
  font-weight: 600;
}

.al-danger {
  color: var(--al-red);
}

.al-main {
  border-radius: 6px;
  background: #6d5ae6;
  color: #fff;
  font-weight: 500;
}

.al-main:hover:not(:disabled) {
  background: #5b48d6;
}

.al-main:focus-visible {
  outline-offset: 2px;
}

.al-main:disabled {
  opacity: 1;
  background: var(--al-off);
  color: var(--al-off-text);
}

@media (max-width: 640px) {

  .alchemy-button {
    height: var(--al-tap);
  }

  .al-is-icon {
    width: var(--al-tap);
  }

}

</style>
