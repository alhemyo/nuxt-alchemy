<script setup lang="ts">

import { ref, watch } from 'vue'
import { getAddress } from './images'

const props = defineProps<{
  text:     string
  /** Path of the image, when the value is one. */
  image?:   string
  /** Whether something else takes its place. */
  isOld?:   boolean
  /** Whether a long text is shown to its end. */
  isWhole?: boolean
}>()

/** Older pictures may be deleted by now. Then the words say what it was. */

const isGone = ref( false )

watch(() => props.image, () => isGone.value = false )

</script>

<template>

  <img
    v-if="image && !isGone"
    class="alchemy-draft-image"
    :class="{ 'al-is-old': isOld }"
    :src="getAddress( image )"
    :alt="text"
    @error="isGone = true"
  >

  <component :is="isOld ? 's' : 'span'" v-else class="alchemy-draft-text" :class="{ 'al-is-old': isOld, 'al-is-whole': isWhole }">{{ text }}</component>

</template>

<style scoped>

.alchemy-draft-image {
  display: block;
  width: auto;
  max-width: 100%;
  height: 56px;
  margin: 2px 0;
  border-radius: 6px;
}

img.al-is-old {
  opacity: 0.45;
}

.alchemy-draft-text {
  display: -webkit-box;
  overflow: hidden;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}

.alchemy-draft-text.al-is-whole {
  display: block;
  white-space: pre-line;
}

.alchemy-draft-text.al-is-old {
  color: var(--al-help);
}

</style>
