<script setup lang="ts">

import EditorIcon from './EditorIcon.vue'

/** Choices to click on, for a popover. */

defineProps<{
  label:   string
  options: { name: string, value: string }[]
}>()

const chosen = defineModel<string>({ required: true })

</script>

<template>

  <div class="alchemy-options" role="group" :aria-label="label">

    <button
      v-for="{ name, value } in options"
      :key="value"
      type="button"
      :aria-pressed="value === chosen"
      @click="chosen = value"
    >

      {{ name }}

      <EditorIcon v-if="value === chosen" name="check" />

    </button>

  </div>

</template>

<style scoped>

.alchemy-options {
  display: grid;
  min-width: 156px;
  max-height: 320px;
  overflow-y: auto;
}

button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
  min-height: 36px;
  margin: 0;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: none;
  box-shadow: none;
  color: var(--al-ink);
  font: 400 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
  text-align: left;
  text-transform: none;
  cursor: pointer;
}

button:hover {
  background: var(--al-hover);
}

button:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: -2px;
}

.alchemy-icon {
  color: var(--al-accent);
}

@media (max-width: 640px) {

  button {
    min-height: 44px;
  }

}

</style>
