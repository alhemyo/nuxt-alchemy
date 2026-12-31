<script setup lang="ts">

import { ICONS } from './icons'

import type { IconName } from './icons'

withDefaults( defineProps<{
  name:  IconName
  size?: number
}>(), { size: 17 })

</script>

<template>

  <svg
    class="alchemy-icon"
    viewBox="0 0 24 24"
    aria-hidden="true"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    :style="{ width: `${size}px`, height: `${size}px` }"
    v-html="ICONS[name]"
  />

</template>

<style scoped>

/* A site may give every drawing a size and a colour of its own */

.alchemy-icon {
  display: block;
  flex: none;
  max-width: none;
  margin: 0;
  fill: none;
  stroke: currentcolor;
}

</style>
