<script setup lang="ts">

defineProps<{
  label: string
}>()

const isOn = defineModel<boolean>({ required: true })

</script>

<template>

  <button
    type="button"
    role="switch"
    class="alchemy-toggle"
    :aria-label="label"
    :aria-checked="isOn"
    @click="isOn = !isOn"
  ><span /></button>

</template>

<style scoped>

.alchemy-toggle {
  display: grid;
  flex: none;
  place-items: center end;
  width: 36px;
  min-width: 0;
  height: 28px;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  box-shadow: none;
  cursor: pointer;
}

.alchemy-toggle:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 2px;
}

span {
  display: block;
  width: 36px;
  height: 20px;
  padding: 2px;
  border-radius: 10px;
  background: var(--al-track);
  transition: background-color 0.15s;
}

span::before {
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  content: '';
  transition: transform 0.15s;
}

[aria-checked='true'] span {
  background: #6d5ae6;
}

[aria-checked='true'] span::before {
  transform: translateX(16px);
}

@media (max-width: 640px) {

  .alchemy-toggle {
    width: 52px;
    height: var(--al-tap);
  }

}

@media (prefers-reduced-motion: reduce) {

  span,
  span::before {
    transition: none;
  }

}

</style>
