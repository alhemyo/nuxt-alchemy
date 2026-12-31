<script setup lang="ts">

import { nameSpot } from './spots'
import { usePencil } from './pencils'
import { isText } from '../shared/definitions'
import { canOpenControl } from './state'
import { ref, computed, useTemplateRef } from 'vue'

import FieldForm from './FieldForm.vue'
import EditorPopover from './EditorPopover.vue'

import type { PageNode, FieldValue, DocumentRef, FieldDefinition } from '../types'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  as:         string
  field:      string
  value:      FieldValue | undefined
  original?:  FieldValue
  reference:  DocumentRef
  definition: FieldDefinition
}>()

const emit = defineEmits<{
  saved: [ value: FieldValue | null, rendered?: PageNode ]
}>()

const isOpen  = ref( false )
const trigger = useTemplateRef<HTMLElement>( 'trigger' )

usePencil( trigger )

/** Links and files have a popover of their own shape. Lists and calendars bring their own space too. */

const look = computed(() => ({ file: 'al-is-link', link: 'al-is-link', date: 'al-is-roomy', select: 'al-is-list' })[props.definition.kind as string] ?? 'al-is-form' )

async function open() {

  if ( !isOpen.value && await canOpenControl())
    isOpen.value = true

}

function show( value: FieldValue | null, rendered?: PageNode ) {

  emit( 'saved', value, rendered )

  // One click says it all

  if ( value === null || [ 'date', 'select' ].includes( props.definition.kind ))
    isOpen.value = false

}

</script>

<template>

  <!-- Clicks are caught on their way in, so a link inside the value doesn't open its page -->

  <component
    :is="as"
    v-bind="{ ...$attrs, ...nameSpot( reference, field ) }"
    ref="trigger"
    class="alchemy-spot"
    role="button"
    tabindex="0"
    aria-haspopup="dialog"
    :class="{ 'alchemy-untranslated': original !== undefined && isText( definition ) }"
    :aria-expanded="isOpen"
    @click.capture.prevent.stop="open"
    @keydown.enter.prevent="open"
    @keydown.space.prevent="open"
  >
    <slot />
  </component>

  <EditorPopover
    v-if="isOpen && trigger"
    :label="definition.label"
    :anchor="trigger"
    @close="isOpen = false"
  >

    <FieldForm
      is-focused
      is-on-page
      :class="look"
      :field="field"
      :value="value"
      :original="original"
      :reference="reference"
      :definition="definition"
      @saved="show"
      @done="isOpen = false"
    />

  </EditorPopover>

</template>

<style scoped>

.al-is-form {
  width: 280px;
  max-width: 100%;
  padding: 9px;
}

.al-is-roomy {
  padding: 7px;
}

</style>
