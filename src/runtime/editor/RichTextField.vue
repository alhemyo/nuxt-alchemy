<script setup lang="ts">

import { nameSpot } from './spots'
import { provideLinkLocale } from './links'
import { reportSave, unsavedFields } from './state'
import { loadText, saveText, offerRetry, contentVersion } from './content'

import {
  ref,
  watch,
  onMounted,
  shallowRef,
  useTemplateRef,
  onBeforeUnmount
} from 'vue'

import RichTextEditor from './RichTextEditor.vue'
import ContentRenderer from '#alchemy/renderer'

import type { SavedText, DocumentRef, BlockContent, EditableText } from '../types'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  as?:       string
  field:     string
  label:     string
  /** What the page shows, until the editor is there. */
  shown?:    object
  reference: DocumentRef
  isInline?: boolean
}>()

const emit = defineEmits<{
  saved: [ text: SavedText ]
}>()

provideLinkLocale(() => props.reference.collection )

const key       = Symbol( 'text' )
const text      = shallowRef<EditableText>()
const round     = ref( 0 )
const editor    = useTemplateRef( 'editor' )
const isReady   = ref( false )
const isInvalid = ref( false )

/** What someone wrote and isn't stored yet. */

let written: BlockContent | undefined

let isGone = false

async function load( attempt = 0 ) {

  try {

    show( await loadText( props.reference, props.field ))

  }
  catch {

    if ( isGone )
      return

    // A new page may just be moving to another address. A moment later, the reference is the new one.

    if ( attempt < 2 ) {

      setTimeout(() => load( attempt + 1 ), 700 )
      return

    }

    reportSave( 'error', 'Couldn\'t load this text.', { run: () => load(), label: 'Try again' })

  }

}

/** Shows a newer version, unless someone is working on this one. */

function show( newer: EditableText ) {

  if ( written || editor.value?.hasFocus())
    return

  // The parts of a developer are found by keys, which come from the text

  const isSame = newer.version === text.value?.version

  text.value = newer

  if ( !isSame && isReady.value )
    round.value++

}

function handleChange( content: BlockContent, isChanged: boolean ) {

  written = isChanged ? content : undefined

  isInvalid.value = false

  if ( isChanged )
    unsavedFields.add( key )
  else
    unsavedFields.delete( key )

}

let isSaving = false

/** Leaving the text saves it. */

async function save() {

  if ( isSaving || !written || !text.value )
    return

  const content = written

  isSaving = true

  try {

    const saved = await saveText({ ...props.reference, content, field: props.field, version: text.value.version })

    // Someone may have gone on typing. That is saved when they leave again.

    const hasMore = written !== content || Boolean( editor.value?.hasFocus())

    if ( hasMore ) {

      text.value = { ...text.value, version: saved.text.version, isUntranslated: saved.text.isUntranslated }

    }
    else {

      forget()
      show( saved.text )

    }

    emit( 'saved', saved )

  }
  catch ( error ) {

    // Keep what was typed, so the editor can correct it. The message shows the reason.

    isInvalid.value = true
    offerRetry( error, save )

  }
  finally {

    isSaving = false

  }

}

function forget() {

  written = undefined
  isInvalid.value = false
  unsavedFields.delete( key )

}

function cancel() {

  forget()
  reportSave( 'idle' )
  editor.value?.reset()
  editor.value?.blur()

}

onMounted(() => load())

onBeforeUnmount(() => {

  isGone = true
  unsavedFields.delete( key )

})

// Undone in the list of drafts, or changed elsewhere

watch( [ contentVersion, () => props.reference.id, () => props.shown ], () => load())

</script>

<template>

  <ContentRenderer v-if="!isReady && shown" v-bind="$attrs" :tag="as ?? 'div'" :value="shown" />

  <RichTextEditor
    v-if="text"
    v-bind="{ ...$attrs, ...!isInline && nameSpot( reference, field ) }"
    ref="editor"
    :key="round"
    :as="as"
    :label="label"
    :colors="text.colors"
    :locked="text.locked"
    :content="text.doc"
    :is-inline="isInline"
    :is-simple="field !== 'body'"
    :is-invalid="isInvalid"
    :class="{ 'alchemy-untranslated': text.isUntranslated }"
    @ready="isReady = true"
    @leave="save"
    @cancel="cancel"
    @change="handleChange"
  />

  <!-- Footnotes, which belong to the parts of a developer -->

  <ContentRenderer v-if="isReady && text?.rest.length" :value="{ body: { type: 'root', children: text.rest } }" />

</template>
