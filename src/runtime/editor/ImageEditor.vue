<script setup lang="ts">

import { nameSpot } from './spots'
import { usePencil } from './pencils'
import { getAddLabel } from './values'
import { getDefinition, canOpenControl } from './state'
import { ref, watch, computed, shallowRef, useTemplateRef } from 'vue'

import ImageForm from './ImageForm.vue'
import EditorIcon from './EditorIcon.vue'
import EditorPopover from './EditorPopover.vue'

import type { FieldPart } from './values'
import type { FieldValue, DocumentRef } from '../types'

defineOptions({ inheritAttrs: false })

/** A field with its value, and with the one of the main language while it isn't translated. */

type Part = Omit<FieldPart, 'definition'>

const props = defineProps<{
  image:        Part
  /** What the page gives the image, such as its address and size. Missing without an image. */
  attributes?:  Record<string, unknown>
  description?: Part
  reference:    DocumentRef
}>()

const emit = defineEmits<{
  saved: [ field: string, value: FieldValue | null ]
}>()

const isOpen  = ref( false )
const anchor  = shallowRef<HTMLElement>()
const trigger = useTemplateRef<HTMLElement>( 'trigger' )

usePencil( trigger )

const image       = computed(() => complete( props.image ))
const description = computed(() => props.description && complete( props.description ))

const spot = computed(() => nameSpot( props.reference, props.image.field, props.description?.field ))

/** Adds what the schema says. Undefined for a field that can't be edited. */

function complete( part: Part ): FieldPart | undefined {

  const definition = getDefinition( props.reference.collection, part.field )

  return definition && { ...part, definition }

}

// The first image takes the place of the button while the form still saves the description. The form stays.

watch( trigger, element => {

  if ( element )
    anchor.value = element

}, { flush: 'post' })

async function open() {

  if ( !isOpen.value && await canOpenControl())
    isOpen.value = true

}

</script>

<template>

  <img v-if="!image && attributes" v-bind="{ ...$attrs, ...attributes }">

  <!-- Clicks are caught on their way in, so a link around the image doesn't open its page -->

  <img
    v-else-if="image && attributes"
    v-bind="{ ...$attrs, ...attributes, ...spot }"
    ref="trigger"
    class="alchemy-image alchemy-spot"
    role="button"
    tabindex="0"
    aria-haspopup="dialog"
    :aria-label="`Edit ${image.definition.label}`"
    :aria-expanded="isOpen"
    @click.capture.prevent.stop="open"
    @keydown.enter.prevent="open"
    @keydown.space.prevent="open"
  >

  <!-- With the class of the image, it takes the same place on the page -->

  <button
    v-else-if="image"
    v-bind="spot"
    ref="trigger"
    type="button"
    class="alchemy-no-image"
    :class="$attrs.class"
    aria-haspopup="dialog"
    :title="getAddLabel( image.definition )"
    :aria-label="getAddLabel( image.definition )"
    :aria-expanded="isOpen"
    @click.capture.prevent.stop="open"
  ><EditorIcon name="image" :size="26" /></button>

  <EditorPopover
    v-if="isOpen && anchor && image"
    is-docked
    is-at-end
    :label="image.definition.label"
    :anchor="anchor"
    @close="isOpen = false"
  >

    <ImageForm
      :image="image"
      :reference="reference"
      :description="description"
      @saved="( part, value ) => emit( 'saved', part.field, value )"
      @close="isOpen = false"
    />

  </EditorPopover>

</template>

<style scoped>

.alchemy-no-image {
  display: grid;
  box-sizing: border-box;
  place-items: center;
  width: 100%;
  min-height: 160px;
  margin: 0;
  padding: 24px;
  border: 1.5px dashed #b8adff;
  border-radius: 6px;
  background: none;
  color: #5b48d6;
  cursor: pointer;
}

.alchemy-no-image:hover {
  background: rgb(109 90 230 / 6%);
}

.alchemy-no-image:focus-visible,
.alchemy-no-image[aria-expanded='true'] {
  border-color: #6d5ae6;
  outline: none;
}

</style>
