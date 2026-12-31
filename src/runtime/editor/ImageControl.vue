<script setup lang="ts">

import { ref, computed } from 'vue'
import { canCrop, getAddress, describeImage } from './images'

import ImageDialog from './ImageDialog.vue'
import EditorButton from './EditorButton.vue'

const props = defineProps<{
  label:         string
  canRemove?:    boolean
  /** What is used while there is none. */
  suggestion?:   string
  /** Whether it is for shared links, where every picture has the same shape. */
  isForSharing?: boolean
}>()

/** Path of the image. Empty when there is none. */

const path   = defineModel<string>({ required: true })
const opened = ref<'grid' | 'crop'>()

/** A picture the site draws itself may not be there in development. */

const broken = ref( '' )
const shown  = computed(() => path.value || ( props.suggestion !== broken.value ? props.suggestion : undefined ))

</script>

<template>

  <div class="alchemy-image-control" role="group" :aria-label="label">

    <img
      v-if="shown"
      :src="getAddress( shown )"
      :alt="path ? describeImage( path ) : 'The picture that is used now'"
      :class="{ 'al-is-suggested': !path, 'al-is-for-sharing': isForSharing }"
      @error="broken = shown"
    >

    <div class="al-actions">

      <EditorButton icon="image" is-outlined aria-haspopup="dialog" @click="opened = 'grid'">{{ path ? 'Replace' : 'Choose' }}</EditorButton>

      <!-- One for shared links was cut to its shape already -->

      <EditorButton
        v-if="canCrop( path ) && !isForSharing"
        icon="crop"
        is-outlined
        aria-haspopup="dialog"
        @click="opened = 'crop'"
      >
        Crop
      </EditorButton>

      <EditorButton
        v-if="path && canRemove"
        icon="bin"
        look="danger"
        is-outlined
        :aria-label="`Remove ${label}`"
        @click="path = ''"
      >
        Remove
      </EditorButton>

    </div>

    <ImageDialog
      v-if="opened"
      :path="path"
      :is-cropping="opened === 'crop'"
      :is-for-sharing="isForSharing"
      @choose="image => path = image"
      @close="opened = undefined"
    />

  </div>

</template>

<style scoped>

.alchemy-image-control {
  display: grid;
  gap: 4px;
  min-width: 0;
}

/* A pattern behind it shows where an image is transparent */

img {
  display: block;
  max-width: 100%;
  max-height: 140px;
  border-radius: 6px;
  background: repeating-conic-gradient(#e4e2ec 0% 25%, #fff 0% 50%) 0 0 / 16px 16px;
}

/* The shape in which others see it */

.al-is-for-sharing {
  width: 100%;
  max-height: none;
  aspect-ratio: 1200 / 630;
  object-fit: cover;
}

/* Like the grey words in an empty field */

.al-is-suggested {
  opacity: 0.55;
}

.al-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 4px 0 1px;
}

</style>
