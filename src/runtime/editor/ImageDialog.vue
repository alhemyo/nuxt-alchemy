<script setup lang="ts">

import { createEdit } from '../shared/image-edits'
import { useLibrary } from './library'
import { isShareImage } from '../shared/images'
import { ref, computed, onMounted, useTemplateRef } from 'vue'
import { canCrop, readImage, findImages, loadGallery, uploadImage } from './images'

import ImageCrop from './ImageCrop.vue'
import ImageGrid from './ImageGrid.vue'
import EditorDialog from './EditorDialog.vue'

import type { ImageEdit } from '../shared/image-edits'

/** Everything about choosing a picture, in front of the page: the gallery, uploading and cropping. */

const props = defineProps<{
  /** The picture that is used now. */
  path?:         string
  /** Goes straight to cropping it. */
  isCropping?:   boolean
  /** Whether it is for shared links, where every picture has the same shape. */
  isForSharing?: boolean
}>()

const emit = defineEmits<{
  choose: [ path: string ]
  close:  []
}>()

const dialog    = useTemplateRef( 'dialog' )
const showsCrop = ref( Boolean( props.isCropping ))
const library   = useLibrary({ path: props.path, focus: () => dialog.value?.focus(), upload: file => uploadImage( file ) })

const { send, items, picked, search, problem, isAsking, progress } = library

const hasCrop = computed(() => canCrop( picked.value ) && !( props.isForSharing && isShareImage( picked.value )))

function finish( path?: string ) {

  dialog.value?.close()

  if ( path && path !== props.path )
    emit( 'choose', path )

  emit( 'close' )

}

/** One step back at a time. */

function goBack() {

  if ( showsCrop.value && !props.isCropping )
    showCrop( false )
  else if ( isAsking.value )
    isAsking.value = false
  else if ( !showsCrop.value && search.value )
    search.value = ''
  else
    finish()

}

/** What had the focus goes away. Without a new place, it would leave the window. */

function showCrop( isShown: boolean ) {

  dialog.value?.focus()

  problem.value   = ''
  showsCrop.value = isShown

}

/** For shared links, any other picture is copied in the right size. */

async function use( path: string ) {

  picked.value = path

  if ( props.isForSharing && !isShareImage( path ))
    finishWith( await send( 'saving', async () => uploadImage( await readImage( path ), true )))
  else
    finish( path )

}

/** A changed picture is a new one. The other stays in the gallery. */

async function useEdit( edit: ImageEdit | undefined ) {

  if ( edit || props.isForSharing )
    finishWith( await send( 'saving', async () => uploadImage( await readImage( picked.value ), props.isForSharing, edit ?? createEdit())))
  else
    finish( picked.value )

}

/** Someone may have closed it meanwhile. */

function finishWith( path: string | undefined ) {

  if ( path && dialog.value?.isOpen() )
    finish( path )

}

function handleDrop( files: FileList | undefined ) {

  if ( showsCrop.value )
    return

  const [ file ] = findImages( files )

  if ( file )
    library.upload( file )
  else
    problem.value = 'Use a JPEG, PNG or WebP picture.'

}

onMounted( async () => {

  // Without the others, uploading still works

  const found = await loadGallery().catch(() => [])

  // On a page, pictures cut for shared links would only be copies

  items.value = props.isForSharing ? found : found.filter( image => !isShareImage( image.path ))

})

</script>

<template>

  <EditorDialog
    ref="dialog"
    label="Pictures"
    :can-drop="!showsCrop"
    @back="goBack"
    @drop="handleDrop"
    @close="finish()"
  >

    <ImageCrop
      v-if="showsCrop"
      :path="picked"
      :problem="problem"
      :has-back="!isCropping"
      :is-saving="progress === 'saving'"
      :is-for-sharing="isForSharing"
      @back="showCrop( false )"
      @close="finish()"
      @use="useEdit"
    />

    <ImageGrid
      v-else
      :library="library"
      :has-crop="hasCrop"
      @use="use"
      @crop="showCrop( true )"
      @close="finish()"
    />

  </EditorDialog>

</template>
