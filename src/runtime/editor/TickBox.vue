<script setup lang="ts">

/** A checkbox. Goes inside a `<label>`, or gets a label of its own. */

defineProps<{
  label?:   string
  /** Whether only some of what it stands for is ticked. */
  isMixed?: boolean
}>()

const isOn = defineModel<boolean>({ required: true })

</script>

<template>

  <input
    v-model="isOn"
    type="checkbox"
    class="alchemy-tick"
    :aria-label="label"
    :indeterminate="isMixed"
  >

</template>

<style scoped>

.alchemy-tick {
  display: grid;
  flex: none;
  place-content: center;
  width: 16px;
  min-width: 0;
  height: 16px;
  min-height: 0;
  margin: 1px 0;
  padding: 0;
  border: 1.5px solid var(--al-track);
  border-radius: 4px;
  appearance: none;
  background: var(--al-paper);
  box-shadow: none;
  cursor: pointer;
}

.alchemy-tick:checked,
.alchemy-tick:indeterminate {
  border-color: #6d5ae6;
  background: #6d5ae6;
}

.alchemy-tick:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 2px;
}

.alchemy-tick:disabled {
  opacity: 0.4;
  cursor: default;
}

.alchemy-tick:checked::before {
  width: 4px;
  height: 8px;
  margin-top: -2px;
  border: solid #fff;
  border-width: 0 1.5px 1.5px 0;
  content: '';
  transform: rotate(45deg);
}

.alchemy-tick:indeterminate::before {
  width: 8px;
  height: 0;
  margin: 0;
  border: solid #fff;
  border-width: 1.5px 0 0;
  content: '';
  transform: none;
}

</style>
