<script setup lang="ts">

import { canCrop } from './images'
import { isPhone } from './theme'
import { unsavedFields } from './state'
import { saveField, reportProblem } from './content'

import {
  ref,
  watch,
  computed,
  nextTick,
  useTemplateRef,
  onBeforeUnmount
} from 'vue'

import OldWords from './OldWords.vue'
import ImageDialog from './ImageDialog.vue'
import EditorButton from './EditorButton.vue'

import type { FieldPart } from './values'
import type { FieldValue, DocumentRef } from '../types'

const props = defineProps<{
  image:        FieldPart
  /** Missing when the project has no field for it. */
  description?: FieldPart
  reference:    DocumentRef
}>()

const emit = defineEmits<{
  saved: [ part: FieldPart, value: FieldValue | null ]
  close: []
}>()

const key    = Symbol( 'image' )
const input  = useTemplateRef<HTMLInputElement>( 'input' )
const words  = ref( String( props.description?.value ?? '' ))
const isBusy = ref( false )

/** Whether the words may still be about the picture before this one. */

const mayBeOld = ref( false )

const hasImage  = computed(() => ( props.image.value ?? props.image.original ) !== undefined )
const canRemove = computed(() => Boolean( props.image.definition.canRemove ) && props.image.value !== undefined )
const problem   = ref( '' )

/** Without an image, there is nothing else to do. */

const opened = ref<'grid' | 'crop' | undefined>( hasImage.value ? undefined : 'grid' )

async function choose( path: string ) {

  // A cropped picture still shows the same

  const isOther = hasImage.value && opened.value !== 'crop'

  if ( path === props.image.value || !await store( props.image, path ))
    return

  mayBeOld.value = isOther && Boolean( words.value || props.description?.original )

  await nextTick()
  describe()

}

/** What is in the image comes next. On a phone, that would open the keyboard over it. */

function describe() {

  if ( isPhone.value || ( words.value && !mayBeOld.value ))
    return

  // Selected, so typing replaces what was there

  input.value?.focus({ preventScroll: true })
  input.value?.select()

}

// The field for it arrives together with the first image

if ( !hasImage.value )
  watch( input, describe, { flush: 'post' })

/** Closed without a choice, there may still be no image. */

function closeDialog() {

  opened.value = undefined

  if ( !hasImage.value && !isBusy.value )
    emit( 'close' )

}

/** Leaving the words saves them. */

async function saveWords() {

  if ( props.description && words.value !== String( props.description.value ?? '' ))
    await store( props.description, words.value )
  else
    unsavedFields.delete( key )

}

/** Removes the image together with its description, which would be wrong for the next one. */

async function remove() {

  const { description } = props
  const hasWords = description?.value !== undefined && description.definition.canRemove

  if ( await store( props.image, null ) && ( !hasWords || await store( description, null )))
    emit( 'close' )

}

/** @returns whether the server took it */

async function store( part: FieldPart, value: FieldValue | null ) {

  isBusy.value  = true
  problem.value = ''

  try {

    emit( 'saved', part, await saveField({ ...props.reference, field: part.field, value, previous: part.value ?? null }))
    unsavedFields.delete( key )

    return true

  }
  catch ( error ) {

    problem.value = ( error as Error ).message
    reportProblem( error, () => store( part, value ))

    return false

  }
  finally {

    isBusy.value = false

  }

}

function cancel() {

  words.value = String( props.description?.value ?? '' )
  unsavedFields.delete( key )
  emit( 'close' )

}

onBeforeUnmount(() => unsavedFields.delete( key ))

</script>

<template>

  <div class="alchemy-image-form" :class="{ 'al-is-empty': !hasImage && !problem }" @keydown.esc.prevent.stop="cancel">

    <div v-if="hasImage" class="al-row">

      <EditorButton
        icon="image"
        class="al-action"
        aria-haspopup="dialog"
        :disabled="isBusy"
        @click="opened = 'grid'"
      >Replace</EditorButton>

      <EditorButton
        v-if="canCrop( String( image.value ?? '' ))"
        icon="crop"
        class="al-action"
        aria-haspopup="dialog"
        :disabled="isBusy"
        @click="opened = 'crop'"
      >Crop</EditorButton>

      <input
        v-if="description"
        ref="input"
        v-model="words"
        type="text"
        class="alchemy-field"
        aria-label="What is in the picture?"
        :placeholder="String( description.original ?? 'What is in the picture?' )"
        @blur="saveWords"
        @input="mayBeOld = false, unsavedFields.add( key )"
        @keydown.enter.prevent="mayBeOld = false, input?.blur()"
      >

      <EditorButton
        v-if="canRemove"
        icon="bin"
        look="danger"
        label="Remove"
        :disabled="isBusy"
        @click="remove"
      />

    </div>

    <ImageDialog
      v-if="opened"
      :path="String( image.value ?? '' )"
      :is-cropping="opened === 'crop'"
      @choose="choose"
      @close="closeDialog"
    />

    <OldWords v-if="mayBeOld && description" />

    <p v-if="problem" role="alert">{{ problem }}</p>

  </div>

</template>

<style scoped>

/* The dialog is all there is then, with nothing on the page behind it */

:global(.alchemy-popover:has(> .alchemy-image-form.al-is-empty)) {
  visibility: hidden;
}

.alchemy-image-form {
  max-width: 460px;
}

.al-row {
  display: flex;
  align-items: center;
}

.al-action {
  padding: 0 10px;
  font-weight: 500;
}

.al-row .alchemy-field {
  flex: 1 1 210px;
  width: 210px;
  min-width: 0;
  height: 32px;
  padding: 0 10px;
  border: solid var(--al-line);
  border-width: 0 1px;
  border-radius: 0;
  background: none;
}

.al-row .alchemy-field:focus-visible {
  outline-offset: -2px;
}

p {
  margin: 0;
  padding: 4px 12px 8px;
  color: var(--al-red);
  font: 400 12px/16px system-ui, sans-serif;
}

@media (max-width: 640px) {

  .al-row .alchemy-field {
    height: var(--al-tap);
  }

}

</style>
