<script setup lang="ts">

import EditorIcon from './EditorIcon.vue'

/** A button of the editor on the page itself: the dots of an item, or the plus that adds one. */

defineProps<{
  icon:  'dots' | 'plus'
  label: string
}>()

</script>

<template>

  <button type="button" class="alchemy-page-button" :class="`al-is-${icon}`" :title="label" :aria-label="label">

    <EditorIcon :name="icon" :size="18" />

  </button>

</template>

<style scoped>

/* On the site, so always light, whatever the editor looks like */

.alchemy-page-button {
  display: grid;
  box-sizing: border-box;
  place-items: center;
  width: 36px;
  min-width: 0;
  height: 36px;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 1px solid #b8adff;
  border-radius: 50%;
  background: #fff;
  box-shadow: none;
  color: #5b48d6;
  cursor: pointer;
}

.alchemy-page-button:hover {
  background: #f1eff8;
}

.alchemy-page-button:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 2px;
}

.alchemy-page-button:disabled {
  opacity: 0.5;
  cursor: default;
}

.al-is-dots {
  width: 28px;
  height: 28px;
  border: 0;
  border-radius: 8px;
  background: rgb(255 255 255 / 85%);
  color: #5d5875;
}

@media (max-width: 640px) {

  .alchemy-page-button {
    width: 44px;
    height: 44px;
  }

  /* Looks as small as before, but is as easy to hit as the others */

  .al-is-dots {
    border: 8px solid transparent;
    border-radius: 16px;
    background-clip: padding-box;
  }

}

</style>
