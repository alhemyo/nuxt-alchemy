<script setup lang="ts">

import { getAddress } from './images'
import { ref, computed } from 'vue'
import { getFileName } from '../shared/files'

import EditorIcon from './EditorIcon.vue'
import FileDialog from './FileDialog.vue'
import EditorButton from './EditorButton.vue'

const props = defineProps<{
  label:      string
  /** The one of the main language, which the page offers while this one is empty. */
  original?:  string
  canRemove?: boolean
  /** Everything in one row, in a popover on the page. */
  isOnPage?:  boolean
}>()

/** Path of the file. Empty when there is none. */

const path   = defineModel<string>({ required: true })
const isOpen = ref( false )
const shown  = computed(() => path.value || props.original )

</script>

<template>

  <div class="alchemy-file-control" role="group" :aria-label="label" :class="{ 'al-is-row': isOnPage }">

    <!-- Another tab, so nothing on this page is lost -->

    <a
      v-if="shown"
      class="al-file"
      target="_blank"
      :class="{ 'al-is-suggested': !path }"
      :href="getAddress( shown )"
      :title="getFileName( shown )"
    >

      <EditorIcon name="file" :size="16" />

      <span>{{ getFileName( shown ) }}</span>

    </a>

    <div class="al-actions">

      <EditorButton
        icon="file"
        aria-haspopup="dialog"
        :is-outlined="!isOnPage"
        @click="isOpen = true"
      >
        {{ path ? 'Replace' : isOnPage ? 'Choose a file' : 'Choose' }}
      </EditorButton>

      <EditorButton
        v-if="path && canRemove && isOnPage"
        icon="bin"
        look="danger"
        label="Remove"
        @click="path = ''"
      />

      <EditorButton
        v-else-if="path && canRemove"
        icon="bin"
        look="danger"
        is-outlined
        :aria-label="`Remove ${label}`"
        @click="path = ''"
      >
        Remove
      </EditorButton>

    </div>

    <FileDialog
      v-if="isOpen"
      :path="path"
      @choose="file => path = file"
      @close="isOpen = false"
    />

  </div>

</template>

<style scoped>

.alchemy-file-control {
  display: grid;
  gap: 4px;
  min-width: 0;
}

.al-file {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  min-height: 28px;
  color: var(--al-ink);
  font: 400 var(--al-text)/20px system-ui, sans-serif;
  text-decoration: none;
}

.al-file:hover span {
  text-decoration: underline;
}

/* The end of a long name says less than its start */

.al-file span {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* Like the grey words in an empty field */

.al-is-suggested {
  opacity: 0.55;
}

.al-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 1px;
}

/* ---- [ IN A ROW ] */

.al-is-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  max-width: 420px;
}

.al-is-row .al-file {
  flex: 0 1 auto;
  max-width: 240px;
  padding: 0 8px 0 10px;
}

.al-is-row .al-actions {
  flex: none;
  flex-wrap: nowrap;
  gap: 0;
  margin: 0;
}

@media (max-width: 640px) {

  .al-file {
    min-height: var(--al-tap);
  }

}

</style>
