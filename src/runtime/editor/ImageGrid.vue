<script setup lang="ts">

import { computed } from 'vue'
import { getAddress, IMAGE_TYPES } from './images'
import { nameImage, describeUses, searchImages } from './gallery'

import LibraryPanel from './LibraryPanel.vue'

import type { useLibrary } from './library'

const props = defineProps<{
  hasCrop: boolean
  library: ReturnType<typeof useLibrary>
}>()

const emit = defineEmits<{
  use:   [ path: string ]
  crop:  []
  close: []
}>()

const { items, picked, search, current } = props.library

const shown = computed(() => searchImages( items.value ?? [], search.value ))

</script>

<template>

  <LibraryPanel
    word="picture"
    title="Pictures"
    :name="current && nameImage( current )"
    :shown="shown"
    :accept="IMAGE_TYPES.join()"
    :library="library"
    :has-crop="hasCrop"
    @use="path => emit( 'use', path )"
    @crop="emit( 'crop' )"
    @close="emit( 'close' )"
  >

    <div class="al-grid" role="group" aria-label="Choose a picture">

      <button
        v-for="image in shown"
        :key="image.path"
        type="button"
        class="al-tile"
        :aria-label="`${nameImage( image )}. ${describeUses( image )}`"
        :aria-pressed="image.path === picked"
        @click="picked = image.path"
        @dblclick="emit( 'use', image.path )"
      ><img :src="getAddress( image.path )" alt="" loading="lazy"></button>

    </div>

  </LibraryPanel>

</template>

<style scoped>

.al-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

/* A pattern behind it shows where a picture is transparent */

.al-tile {
  display: block;
  width: 100%;
  min-width: 0;
  height: auto;
  min-height: 0;
  aspect-ratio: 4 / 3;
  margin: 0;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 8px;
  background: repeating-conic-gradient(#e4e2ec 0% 25%, #fff 0% 50%) 0 0 / 16px 16px;
  box-shadow: none;
  cursor: pointer;
  scroll-margin: 24px;
}

.al-tile img {
  display: block;
  width: 100%;
  max-width: none;
  height: 100%;
  object-fit: cover;
}

.al-tile:hover img {
  filter: brightness(1.06);
}

.al-tile[aria-pressed='true'],
.al-tile:focus-visible {
  outline: 2.5px solid #6d5ae6;
  outline-offset: 2px;
}

@media (max-width: 640px) {

  .al-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

}

</style>
