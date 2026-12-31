<script setup lang="ts">

import { getAddress } from './images'
import { useLibrary } from './library'
import { getFileName } from '../shared/files'
import { describeUses, searchImages } from './gallery'
import { computed, onMounted, useTemplateRef } from 'vue'
import { loadFiles, uploadFile, ACCEPTED_FILES } from './files'

import EditorIcon from './EditorIcon.vue'
import EditorDialog from './EditorDialog.vue'
import LibraryPanel from './LibraryPanel.vue'

/** Everything about choosing a file that visitors can download, in front of the page. */

const props = defineProps<{
  /** The file that is used now. */
  path?: string
}>()

const emit = defineEmits<{
  choose: [ path: string ]
  close:  []
}>()

const dialog  = useTemplateRef( 'dialog' )
const library = useLibrary({ path: props.path, focus: () => dialog.value?.focus(), upload: uploadFile })

const { items, picked, search, isAsking } = library

const shown = computed(() => searchImages( items.value ?? [], search.value ))

function finish( path?: string ) {

  dialog.value?.close()

  if ( path && path !== props.path )
    emit( 'choose', path )

  emit( 'close' )

}

/** One step back at a time. */

function goBack() {

  if ( isAsking.value )
    isAsking.value = false
  else if ( search.value )
    search.value = ''
  else
    finish()

}

// Without the others, uploading still works

onMounted( async () => items.value = await loadFiles().catch(() => []))

</script>

<template>

  <EditorDialog
    ref="dialog"
    label="Files"
    can-drop
    @back="goBack"
    @drop="files => library.upload( files?.[0] )"
    @close="finish()"
  >

    <LibraryPanel
      word="file"
      title="Files"
      :name="picked && getFileName( picked )"
      :shown="shown"
      :accept="ACCEPTED_FILES"
      :library="library"
      @use="finish"
      @close="finish()"
    >

      <ul aria-label="Choose a file">

        <li v-for="file in shown" :key="file.path" :class="{ 'al-is-picked': file.path === picked }">

          <button
            type="button"
            class="al-file"
            :aria-pressed="file.path === picked"
            @click="picked = file.path"
            @dblclick="finish( file.path )"
          >

            <EditorIcon name="file" />

            <span class="al-name">{{ getFileName( file.path ) }}</span>

            <small>{{ describeUses( file ) }}</small>

          </button>

          <!-- Another tab, so nothing on this page is lost -->

          <a
            class="alchemy-button al-is-icon"
            target="_blank"
            title="Open"
            :href="getAddress( file.path )"
            :aria-label="`Open ${getFileName( file.path )}`"
          ><EditorIcon name="eye" /></a>

        </li>

      </ul>

    </LibraryPanel>

  </EditorDialog>

</template>

<style scoped>

ul {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  display: flex;
  align-items: center;
  min-width: 0;
  margin: 0;
  padding: 0 8px 0 0;
  border: 1px solid var(--al-line);
  border-radius: 8px;
}

li::before {
  content: none;
}

li:hover {
  background: var(--al-hover);
}

li.al-is-picked {
  outline: 2.5px solid #6d5ae6;
  outline-offset: -1px;
}

.al-file {
  display: grid;
  flex: 1;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 1px 12px;
  align-items: center;
  min-width: 0;
  margin: 0;
  padding: 10px 14px;
  border: 0;
  background: none;
  color: var(--al-ink);
  font: 400 var(--al-text)/20px system-ui, sans-serif;
  text-align: left;
  cursor: pointer;
}

.al-file .alchemy-icon {
  grid-row: span 2;
  color: var(--al-mute);
}

.al-name,
small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.al-name {
  font-weight: 500;
}

small {
  color: var(--al-help);
  font-size: 12px;
  line-height: 16px;
}

</style>
