<script setup lang="ts">

import { ref, watch, computed } from 'vue'

import EditorIcon from './EditorIcon.vue'

/** Shows who an editor is: their picture at Google or GitHub, or their initials. */

const props = defineProps<{
  name:         string
  /** Width and height in pixels. */
  size:         number
  picture?:     string
  /** Shows that it is about their assistant, and not themselves. */
  isAssistant?: boolean
}>()

const isBroken = ref( false )

const initials = computed(() => {

  const words = props.name.split( /[^\p{L}\p{N}]+/u ).filter( Boolean )

  return words.slice( 0, 2 ).map( word => [ ...word ][0]!.toUpperCase()).join( '' )

})

watch(() => props.picture, () => isBroken.value = false )

</script>

<template>

  <span class="alchemy-face" aria-hidden="true" :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${Math.round( size * 0.4 )}px` }">

    <img
      v-if="picture && !isBroken"
      alt=""
      referrerpolicy="no-referrer"
      :src="picture"
      @error="isBroken = true"
    >

    <template v-else>{{ initials }}</template>

    <span v-if="isAssistant" class="al-plug">
      <EditorIcon name="plug" :size="Math.round( size * 0.45 )" />
    </span>

  </span>

</template>

<style scoped>

.alchemy-face {
  position: relative;
  display: grid;
  flex: none;
  place-items: center;
  border-radius: 50%;
  background: var(--al-face);
  color: #fff;
  font-weight: 600;
  line-height: 1;
}

.al-plug {
  position: absolute;
  right: -4px;
  bottom: -4px;
  padding: 1px;
  border-radius: 50%;
  background: var(--al-paper);
  color: var(--al-ink);
}

img {
  display: block;
  width: 100%;
  max-width: none;
  height: 100%;
  border-radius: 50%;
}

</style>
