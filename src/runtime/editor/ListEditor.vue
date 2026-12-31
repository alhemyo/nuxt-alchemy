<script setup lang="ts">

import { useList } from './lists'
import { nameSpot } from './spots'
import { isPhone } from './theme'
import { shownFields } from '../shared/shown'
import { provideLinkLocale } from './links'
import { findText, selectText } from './new-text'
import { getDefinition, canOpenControl } from './state'

import {
  ref,
  computed,
  nextTick,
  onMounted,
  shallowRef,
  useTemplateRef
} from 'vue'

import ItemTools from './ItemTools.vue'
import ItemFields from './ItemFields.vue'
import ItemHandle from './ItemHandle.vue'
import PageButton from './PageButton.vue'
import NewItemForm from './NewItemForm.vue'
import EditorPopover from './EditorPopover.vue'

import type { DocumentRef, FieldDefinition } from '../types'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  as:         string
  field:      string
  items:      unknown[]
  itemAs:     string
  reference:  DocumentRef
  originals?: unknown[]
  itemClass?: unknown
  /** Whether the main language decides which items there are. */
  isTranslation?: boolean
}>()

const emit = defineEmits<{
  saved: [ items: unknown[] ]
}>()

provideLinkLocale(() => props.reference.collection )

defineSlots<{
  default: ( props: { item: unknown, index: number }) => unknown
}>()

// A list that can't be edited has no definition. It is then shown as it is for visitors.

const known      = computed(() => getDefinition( props.reference.collection, props.field ))
const definition = computed<FieldDefinition>(() => known.value ?? { kind: 'list', field: props.field, label: '' })

/** The open popover: for the item with this key, or for a new one. */

const active = shallowRef<{ item?: string, anchor: HTMLElement }>()

const {
  add,
  drop,
  move,
  remove,
  getKey,
  isBusy,
  isFull,
  isFixed,
  dragged,
  getTitle,
  canRemove,
  startDrag,
  addStarter,
  originalText
} = useList(() => ({ items: props.items, originals: props.originals, reference: props.reference, definition: definition.value, isTranslation: props.isTranslation }), items => emit( 'saved', items ))

const canAdd      = computed(() => Boolean( definition.value.canAdd ) && !isFixed.value && !isFull.value )
const activeIndex = computed(() => props.items.findIndex(( _, index ) => getKey( index ) === active.value?.item ))

/** Without a translation, the page shows the list of the main language. */

const isUntranslated = computed(() => Boolean( originalText.value ))
const shownItems     = computed(() => isUntranslated.value ? props.originals! : props.items )

// ---- [ LAYOUT ]

const list       = useTemplateRef<HTMLElement>( 'list' )
const isGrid     = ref( false )
const isVertical = ref( false )

onMounted(() => {

  const { display, flexDirection } = getComputedStyle( list.value! )

  isGrid.value = display.includes( 'grid' ) || ( display.includes( 'flex' ) && flexDirection.startsWith( 'row' ))

})

function getElements() {

  return [ ...list.value?.children ?? [] ].filter( element => element.classList.contains( 'alchemy-item' )) as HTMLElement[]

}

// ---- [ ONE ITEM ]

/** Fields of an item that the page doesn't show, such as where it leads. The others are edited in place. */

const hiddenFields = computed(() => {

  const shown = [ ...shownFields.values() ]
    .filter( item => item.id === props.reference.id && item.collection === props.reference.collection )
    .flatMap( item => item.fields )

  const path = `${props.field}.${active.value?.item}`

  return ( definition.value.fields ?? []).filter( field => !shown.includes( field.field ? `${path}.${field.field}` : path ))

})

/** One link or file fits between the buttons. */

const onlyLink = computed(() => hiddenFields.value.length === 1 && [ 'file', 'link' ].includes( hiddenFields.value[0]!.kind ) ? hiddenFields.value : undefined )

async function open( anchor: HTMLElement, item: string ) {

  if ( active.value?.item === item ) {

    active.value = undefined
    return

  }

  if ( !await canOpenControl())
    return

  // Items below each other move up and down, not left and right

  const [ first, second ] = getElements()

  isVertical.value = Boolean( first && second && second.getBoundingClientRect().top >= first.getBoundingClientRect().bottom - 1 )
  active.value     = { item, anchor }

}

function removeActive() {

  const index = activeIndex.value

  active.value = undefined
  remove( index )

}

// ---- [ A NEW ITEM ]

async function addItem( event: MouseEvent ) {

  const anchor = event.currentTarget as HTMLElement

  if ( !await canOpenControl())
    return

  if ( !await addStarter()) {

    active.value = { anchor }
    return

  }

  await nextTick()

  const element = getElements().at( -1 )
  const text    = await findText(() => element )
  const handle  = element?.querySelector<HTMLElement>( '.alchemy-handle' )

  element?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })

  // What is there is only an example, so typing replaces it

  if ( text )
    selectText( text )
  else if ( handle )
    await open( handle, getKey( props.items.length - 1 ))

}

</script>

<template>

  <component
    :is="as"
    v-bind="{ ...$attrs, ...nameSpot( reference, field ) }"
    ref="list"
    :class="{ 'alchemy-spot alchemy-untranslated': isUntranslated }"
  >

    <component
      :is="itemAs"
      v-for="( item, index ) in shownItems"
      :key="isUntranslated ? `original-${index}` : getKey( index )"
      :class="[ itemClass, { 'alchemy-item': known && !isUntranslated, 'al-is-dragged': dragged === index } ]"
      @drop.prevent="drop( index )"
      @dragend="dragged = undefined"
      @dragover="( event: DragEvent ) => dragged !== undefined && event.preventDefault()"
    >

      <slot :item="item" :index="index" />

      <!-- Dots -->

      <ItemHandle
        v-if="known && !isFixed && !isUntranslated"
        :title="getTitle( index )"
        :is-open="active?.item === getKey( index )"
        :can-drag="!isPhone && items.length > 1"
        @open="button => open( button, getKey( index ))"
        @dragstart="event => startDrag( index, event )"
      />

    </component>

    <!-- Beside the last one, where the layout has a place for it -->

    <component :is="itemAs" v-if="canAdd && isGrid" key="add" class="alchemy-add">

      <PageButton icon="plus" :label="`Add to ${definition.label}`" :disabled="isBusy" @click.prevent.stop="addItem" />

    </component>

  </component>

  <div v-if="canAdd && !isGrid" class="alchemy-add al-is-below">

    <PageButton icon="plus" :label="`Add to ${definition.label}`" :disabled="isBusy" @click.prevent.stop="addItem" />

  </div>

  <!-- What the page can't show -->

  <EditorPopover
    v-if="active && active.item === undefined"
    :label="definition.label"
    :anchor="active.anchor"
    @close="active = undefined"
  >

    <NewItemForm
      class="alchemy-item-form"
      :add="add"
      :definition="definition"
      @close="active = undefined"
    />

  </EditorPopover>

  <EditorPopover
    v-else-if="active && activeIndex >= 0"
    :key="active.item"
    is-docked
    is-at-end
    :label="getTitle( activeIndex )"
    :anchor="active.anchor"
    @close="active = undefined"
  >

    <ItemTools
      :count="items.length"
      :index="activeIndex"
      :title="getTitle( activeIndex )"
      :is-busy="isBusy"
      :can-remove="canRemove"
      :is-vertical="isVertical"
      @move="to => move( activeIndex, to )"
      @remove="removeActive"
    >

      <ItemFields
        v-if="onlyLink"
        is-on-page
        :item="active.item!"
        :items="items"
        :fields="onlyLink"
        :reference="reference"
        :definition="definition"
        @close="active = undefined"
      />

    </ItemTools>

    <ItemFields
      v-if="hiddenFields.length && !onlyLink"
      class="alchemy-item-form"
      :item="active.item!"
      :items="items"
      :fields="hiddenFields"
      :reference="reference"
      :definition="definition"
      @close="active = undefined"
    />

  </EditorPopover>

</template>

<style>

/* Not scoped, as the items belong to the project */

.alchemy-item.al-is-dragged {
  opacity: 0.4;
}

.alchemy-add {
  align-self: center;
  justify-self: start;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  list-style: none;
}

.alchemy-add::before,
.alchemy-add::marker {
  content: none;
}

.alchemy-add.al-is-below {
  margin-top: 20px;
}

.alchemy-item-form {
  width: 280px;
  max-width: 100%;
  padding: 9px;
}

.alchemy-item-tools + .alchemy-item-form {
  border-top: 1px solid var(--al-line);
}

@media (max-width: 640px) {

  .alchemy-add {
    justify-self: center;
    width: max-content;
    margin-right: auto;
    margin-left: auto;
  }

}

</style>
