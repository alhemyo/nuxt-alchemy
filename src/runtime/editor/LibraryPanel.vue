<script setup lang="ts">

import { describeUses } from './gallery'
import { watch, nextTick, useTemplateRef } from 'vue'

import ConfirmRow from './ConfirmRow.vue'
import EditorIcon from './EditorIcon.vue'
import EditorButton from './EditorButton.vue'

import type { useLibrary } from './library'
import type { GalleryImage } from '../types'

/** The parts around a list of pictures or files: search and upload on top, and what is chosen at the bottom. */

const props = defineProps<{
  /** Name of what is chosen. */
  name?:    string
  /** What one of them is called. */
  word:     'file' | 'picture'
  title:    string
  /** Those the search found. */
  shown:    GalleryImage[]
  /** Kinds of files the browser offers to upload. */
  accept:   string
  library:  ReturnType<typeof useLibrary>
  hasCrop?: boolean
}>()

const emit = defineEmits<{
  use:   [ path: string ]
  crop:  []
  close: []
}>()

const { items, picked, remove, search, upload, current, problem, removed, restore, isAsking, progress, canDelete } = props.library

const list  = useTemplateRef<HTMLElement>( 'list' )
const files = useTemplateRef<HTMLInputElement>( 'files' )

function handleChoice( event: Event ) {

  const input = event.target as HTMLInputElement

  upload( input.files?.[0] )

  // Choosing the same file again should work too

  input.value = ''

}

// The question is about one of them

watch( picked, () => isAsking.value = false )

// The one that is used now may be far down, and a new one is at the top

watch( items, async () => {

  await nextTick()
  list.value?.querySelector( '[aria-pressed="true"]' )?.scrollIntoView({ block: 'nearest' })

}, { immediate: true })

</script>

<template>

  <header>

    <h2>{{ title }}</h2>

    <!-- Enter would save a form around it -->

    <label>

      <EditorIcon name="find" :size="16" />

      <input
        v-model="search"
        type="text"
        class="alchemy-field"
        autocomplete="off"
        spellcheck="false"
        :aria-label="`Find a ${word}`"
        :placeholder="`Find a ${word}`"
        @keydown.enter.prevent
      >

    </label>

    <EditorButton
      icon="send"
      class="al-upload"
      is-outlined
      :disabled="Boolean( progress )"
      @click="files?.click()"
    >{{ progress === 'uploading' ? 'Uploading…' : 'Upload' }}</EditorButton>

    <EditorButton icon="x" class="al-close" label="Close" @click="emit( 'close' )" />

    <input
      ref="files"
      type="file"
      hidden
      :accept="accept"
      @change="handleChoice"
    >

  </header>

  <div ref="list" class="al-items">

    <slot v-if="shown.length" />

    <p v-else-if="items" class="al-nothing" role="status">{{ search ? 'Nothing found' : `No ${word}s yet` }}</p>

  </div>

  <footer v-if="isAsking">

    <ConfirmRow :question="`Delete this ${word} for good?`" @cancel="isAsking = false" @confirm="remove" />

  </footer>

  <footer v-else>

    <p v-if="problem" class="al-problem" role="alert">{{ problem }}</p>

    <div v-else class="al-about">

      <template v-if="current">

        <span class="al-name">{{ name }}</span>

        <span class="al-uses">{{ describeUses( current ) }}</span>

      </template>

      <template v-else-if="removed">

        <span class="al-name" role="status">{{ word === 'file' ? 'File' : 'Picture' }} deleted</span>

        <span class="al-uses">Publish to update the site</span>

      </template>

    </div>

    <div class="al-actions">

      <EditorButton
        v-if="canDelete"
        icon="bin"
        look="danger"
        class="al-delete"
        label="Delete"
        :disabled="Boolean( progress )"
        @click="remove"
      />

      <EditorButton
        v-if="removed && !current"
        icon="undo"
        is-outlined
        :disabled="Boolean( progress )"
        @click="restore"
      >Undo</EditorButton>

      <EditorButton
        v-if="hasCrop"
        icon="crop"
        is-outlined
        :disabled="Boolean( progress )"
        @click="emit( 'crop' )"
      >Crop</EditorButton>

      <EditorButton look="main" :disabled="!current || Boolean( progress )" @click="emit( 'use', picked )">{{ progress === 'saving' ? 'Saving…' : `Use ${word}` }}</EditorButton>

    </div>

  </footer>

</template>

<style scoped>

header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 10px;
  padding: 16px 16px 16px 24px;
}

h2 {
  flex: none;
  margin: 0;
  color: inherit;
  font: 600 16px/22px system-ui, sans-serif;
  letter-spacing: normal;
}

label {
  position: relative;
  flex: 0 1 300px;
  margin: 0 0 0 auto;
}

label .alchemy-icon {
  position: absolute;
  top: 50%;
  left: 9px;
  color: var(--al-help);
  pointer-events: none;
  transform: translateY(-50%);
}

.alchemy-ui label .alchemy-field {
  width: 100%;
  padding-left: 32px;
}

/* ---- [ WHAT THERE IS ] */

.al-items {
  flex: 1 1 0;
  min-height: 0;
  padding: 5px 24px 20px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.al-nothing {
  margin: 0;
  padding: 48px 0;
  color: var(--al-mute);
  text-align: center;
}

/* ---- [ WHAT IS CHOSEN ] */

footer {
  display: flex;
  flex: none;
  align-items: center;
  gap: 16px;
  padding: 12px 24px 14px;
  border-top: 1px solid var(--al-line);
}

.al-about {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  min-height: 37px;
}

.al-name,
.al-uses {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.al-name {
  font-weight: 500;
}

.al-uses {
  color: var(--al-help);
  font-size: 12px;
  line-height: 16px;
}

.al-problem {
  flex: 1;
  margin: 0;
  color: var(--al-red);
}

.al-actions {
  display: flex;
  gap: 8px;
}

/* As high as what it takes the place of, so nothing jumps */

.alchemy-confirm {
  flex: 1;
  gap: 8px;
  min-height: 37px;
}

@media (max-width: 640px) {

  header {
    flex-wrap: wrap;
    gap: 6px 8px;
    padding: 10px 16px 12px;
  }

  h2 {
    flex: 1 0 calc(100% - 52px);
  }

  .al-close {
    order: 1;
    margin-right: -10px;
  }

  label,
  .al-upload {
    order: 2;
  }

  label {
    flex: 1 1 0;
  }

  .al-items {
    padding: 5px 16px 16px;
  }

  footer {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
    padding: 12px 16px 16px;
  }

  .al-about,
  .al-problem {
    flex: none;
  }

  .al-actions .alchemy-button:not(.al-delete) {
    flex: 1;
  }

}

</style>
