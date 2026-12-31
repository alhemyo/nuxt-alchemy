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
    fill="none"
    stroke="currentColor"
    viewBox="0 0 24 24"
    aria-hidden="true"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    :width="size"
    :height="size"
    v-html="ICONS[name]"
  />

</template>

<style scoped>

/* A site may give every drawing a size of its own */

.alchemy-icon {
  display: block;
  flex: none;
  max-width: none;
  margin: 0;
}

</style>
