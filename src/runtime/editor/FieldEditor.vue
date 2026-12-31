<script setup lang="ts">

import { isText } from '../shared/definitions'
import { getAddLabel } from './values'
import { computed } from 'vue'
import { getDefinition } from './state'

import TextEditor from './TextEditor.vue'
import ValueEditor from './ValueEditor.vue'
import RichTextField from './RichTextField.vue'

import type { FieldPart } from './values'
import type { PageNode, FieldValue, DocumentRef } from '../types'

const props = defineProps<{
  as:        string
  field:     string
  value:     FieldValue | undefined
  /** Where the text leads, when it is a link or a button. */
  link?:     Omit<FieldPart, 'definition'>
  /** Value in the main language, while this one isn't translated. */
  original?: FieldValue
  /** What visitors see, when it is Markdown. */
  rendered?: object
  reference: DocumentRef
}>()

const emit = defineEmits<{
  saved:  [ value: FieldValue | null, rendered?: PageNode ]
  linked: [ value: FieldValue | null ]
}>()

const slots = defineSlots<{
  default?: () => unknown
}>()

// Missing for a type that can't be edited yet. The field is then shown as it is for visitors.

const definition = computed(() => getDefinition( props.reference.collection, props.field ))

const linkPart = computed(() => {

  const linkDefinition = props.link && getDefinition( props.reference.collection, props.link.field )

  return linkDefinition && { ...props.link!, definition: linkDefinition }

})

// Text shown as it is can be edited in place. Anything else needs a control of its own.

const isInPlace = computed(() => isText( definition.value ) && !slots.default )

</script>

<template>

  <component :is="as" v-if="!definition"><slot>{{ value }}</slot></component>

  <RichTextField
    v-else-if="definition.kind === 'markdown' && isInPlace"
    :as="as"
    :field="field"
    :label="definition.label"
    :shown="rendered"
    :reference="reference"
    @saved="text => emit( 'saved', text.value, text.rendered )"
  />

  <TextEditor
    v-else-if="isInPlace"
    :as="as"
    :link="linkPart"
    :field="field"
    :value="value"
    :original="original"
    :reference="reference"
    :definition="definition"
    @saved="saved => emit( 'saved', saved )"
    @linked="saved => emit( 'linked', saved )"
  />

  <ValueEditor
    v-else
    :as="as"
    :field="field"
    :value="value"
    :original="original"
    :reference="reference"
    :definition="definition"
    @saved="( saved, body ) => emit( 'saved', saved, body )"
  >
    <slot v-if="value !== undefined || original !== undefined">{{ value ?? original }}</slot>

    <span v-else class="alchemy-empty">{{ getAddLabel( definition ) }}</span>

  </ValueEditor>

</template>

<style scoped>

.alchemy-empty {
  opacity: 0.5;
}

</style>
