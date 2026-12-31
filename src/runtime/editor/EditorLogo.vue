<script setup lang="ts">

import { SIGN, WORD, WORD_BOX } from '../shared/logo'

defineProps<{
  /** Whether the name comes out on the right of the sign. */
  isNamed: boolean
}>()

</script>

<template>

  <div class="alchemy-logo" :class="{ 'al-is-named': isNamed }" role="img" aria-label="Alchemy">

    <svg
      viewBox="0 0 48 48"
      stroke-width="3.2"
      stroke-linecap="round"
      stroke-linejoin="round"
    ><path :d="SIGN" /></svg>

    <svg class="al-word" :viewBox="WORD_BOX"><path :d="WORD" /></svg>

  </div>

</template>

<style scoped>

.alchemy-logo {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--al-ink);
}

svg {
  display: block;
  flex: none;
  width: 24px;
  max-width: none;
  height: 24px;
  fill: none;
  stroke: currentcolor;
}

.al-word {
  width: 70px;
  height: 18px;
  fill: currentcolor;
  stroke: none;
  opacity: 0;
  clip-path: inset(0 100% 0 0);
  transform: translateX(-8px);
  transition: clip-path 0.3s cubic-bezier(0.2, 0.8, 0.2, 1), opacity 0.2s, transform 0.3s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.al-is-named .al-word {
  opacity: 1;
  clip-path: inset(0);
  transform: none;
  transition-delay: 0.1s;
}

@media (prefers-reduced-motion: reduce) {

  .al-word {
    transition: none;
  }

}

</style>
