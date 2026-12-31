<script setup lang="ts">

import EditorIcon from './EditorIcon.vue'

/** One thing in a list of the bar. A click goes to its place on the site. */

</script>

<template>

  <button type="button" class="alchemy-page-row">

    <slot />

    <EditorIcon name="right" :size="15" />

  </button>

</template>

<style scoped>

.alchemy-page-row {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-width: 0;
  min-height: 46px;
  margin: 0;
  padding: 6px 8px;
  border: 0;
  border-radius: 8px;
  background: none;
  box-shadow: none;
  color: var(--al-ink);
  font: 400 var(--al-text)/19px system-ui, sans-serif;
  letter-spacing: normal;
  text-align: left;
  text-transform: none;
  cursor: pointer;
}

.alchemy-page-row:hover {
  background: var(--al-hover);
}

.alchemy-page-row:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: -2px;
}

.alchemy-icon {
  flex: none;
  color: var(--al-help);
}

@media (max-width: 640px) {

  .alchemy-page-row {
    min-height: 44px;
  }

}

</style>
