<script setup lang="ts" generic="T extends string">

import type { SwitchItem } from './panels'

/** Chooses between two parts of a panel. */

defineProps<{
  label: string
  items: SwitchItem<T>[]
  value: T
}>()

const emit = defineEmits<{
  choose: [ value: T ]
}>()

</script>

<template>

  <div class="alchemy-switch" role="group" :aria-label="label">

    <button
      v-for="item in items"
      :key="item.value"
      type="button"
      :title="item.title"
      :aria-label="item.title"
      :aria-pressed="item.value === value"
      @click="emit( 'choose', item.value )"
    >{{ item.name }}<i v-if="item.isOpen" /></button>

  </div>

</template>

<style scoped>

.alchemy-switch {
  display: flex;
  flex: none;
  gap: 2px;
  margin: 8px 16px;
  padding: 2px;
  border-radius: 8px;
  background: var(--al-shade);
}

button {
  flex: 1 1 0;
  min-width: 0;
  height: 26px;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  box-shadow: none;
  color: var(--al-mute);
  font: 500 13px/1 system-ui, sans-serif;
  letter-spacing: normal;
  text-transform: none;
  cursor: pointer;
  transition: background-color 0.15s, color 0.15s;
}

button[aria-pressed='true'] {
  background: var(--al-raised);
  box-shadow: 0 1px 2px rgb(28 26 39 / 14%);
  color: var(--al-ink);
}

i {
  display: inline-block;
  width: 5px;
  height: 5px;
  margin-left: 5px;
  border-radius: 50%;
  background: var(--al-accent);
  vertical-align: middle;
}

button:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 1px;
}

@media (max-width: 640px) {

  button {
    height: 32px;
  }

}

</style>
