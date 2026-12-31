<script setup lang="ts">

import { toggleMark, deleteSelection } from 'prosemirror-commands'
import { canCrop } from './images'
import { CODE_BLOCK } from '../shared/code'
import { NodeSelection } from 'prosemirror-state'
import { LINK_HELP, isSafeLink, completeLink } from '../shared/links'
import { isPhone, keyboard } from './theme'

import {
  schema,
  getKind,
  setImage,
  convertTo,
  addParagraph,
  getSelectedImage
} from './rich-text'

import {
  ref,
  watch,
  computed,
  nextTick,
  onMounted,
  useTemplateRef,
  onBeforeUnmount
} from 'vue'

import OldWords from './OldWords.vue'
import CodeTools from './CodeTools.vue'
import LinkInput from './LinkInput.vue'
import ImageDialog from './ImageDialog.vue'
import EditorButton from './EditorButton.vue'

import type { BlockKind } from './rich-text'
import type { EditorView } from 'prosemirror-view'
import type { Command, EditorState } from 'prosemirror-state'

const props = defineProps<{
  view:      EditorView
  state:     EditorState
  /** In a form, the bar is a part of it. On the page, it stays beside the text. */
  isInline?: boolean
  /** A field has no headings, no quotes, no code and no images. */
  isSimple?: boolean
}>()

const emit = defineEmits<{
  leave: []
}>()

const isLinkOpen = defineModel<boolean>( 'isLinkOpen', { required: true })

const GAP = 12

/** Between the ring around a text and the bar beside it. */

const SPACE = 16

const address  = ref( '' )
const problem  = ref( '' )
const element  = useTemplateRef<HTMLElement>( 'element' )
const input    = useTemplateRef( 'input' )
const position = ref({ top: '0px', left: '0px' })

const kind     = computed(() => getKind( props.state ))
const image    = computed(() => getSelectedImage( props.state ))
const isList   = computed(() => kind.value?.endsWith( '_list' ) ?? false )
const isCode   = computed(() => kind.value === CODE_BLOCK )
const isLocked = computed(() => props.state.selection instanceof NodeSelection && !image.value )

/** On a phone, the bar is at the bottom, above the keyboard. */

const style = computed(() => props.isInline ? undefined : isPhone.value ? { left: '16px', bottom: `${keyboard.value + 13}px` } : position.value )

/** Changes the kind of the paragraphs, or back to plain text when they are that already. */

function toggleKind( next: BlockKind ) {

  run( convertTo( kind.value === next ? 'paragraph' : next ))

}

function apply( command: Command ) {

  command( props.view.state, props.view.dispatch )

}

function run( command: Command ) {

  apply( command )
  props.view.focus()

}

// ---- [ PLACE ]

/** Finds the paragraph or list at the cursor. */

function findBlock() {

  const { $from } = props.state.selection
  const element   = props.view.nodeDOM( $from.posAtIndex( Math.min( $from.index( 0 ), props.state.doc.childCount - 1 ), 0 ))

  return element instanceof HTMLElement ? element : props.view.dom

}

/** Stays on the right of the text, at the height of the cursor. Without room there, it goes above. */

function place() {

  if ( !element.value || props.isInline || isPhone.value )
    return

  const { width, height } = element.value.getBoundingClientRect()

  const screen = document.documentElement.clientWidth
  const text   = props.view.dom.getBoundingClientRect()
  const block  = findBlock().getBoundingClientRect()
  const right  = text.right + SPACE

  if ( right + width + GAP <= screen ) {

    position.value = { top: `${clampTop( block.top - 5, height )}px`, left: `${right}px` }
    return

  }

  const above = block.top - height - GAP

  position.value = {
    top:  `${above >= GAP ? above : clampTop( block.bottom + GAP, height )}px`,
    left: `${Math.max( GAP, Math.min( block.left, screen - width - GAP ))}px`
  }

}

function clampTop( top: number, height: number ) {

  return Math.max( GAP, Math.min( top, window.innerHeight - height - GAP ))

}

let observer: ResizeObserver | undefined

watch(() => props.state, place, { flush: 'post' })

onMounted(() => {

  observer = new ResizeObserver( place )

  observer.observe( props.view.dom )
  observer.observe( element.value! )

  window.addEventListener( 'scroll', place, { capture: true, passive: true })
  window.addEventListener( 'resize', place )

})

onBeforeUnmount(() => {

  observer?.disconnect()
  window.removeEventListener( 'scroll', place, { capture: true })
  window.removeEventListener( 'resize', place )

})

// ---- [ FORMATTING ]

function isActive( name: 'em' | 'link' | 'strong' ) {

  const { doc, selection, storedMarks } = props.state
  const { from, to, empty, $from }      = selection
  const type = schema.marks[name]!

  return empty ? Boolean( type.isInSet( storedMarks ?? $from.marks())) : doc.rangeHasMark( from, to, type )

}

/** Finds the link at the cursor, or takes what is selected. */

function findRange() {

  const { doc, selection } = props.state
  const { from, to, empty, $from } = selection
  const type = schema.marks.link!
  const mark = type.isInSet( $from.marks()) ?? type.isInSet( doc.nodeAt( from )?.marks ?? [] )

  if ( !empty || !mark )
    return { to, from, mark }

  let start = $from.start()
  let range = { to, from, mark }

  // Neighbours with the same link belong to it, such as a bold word inside

  let run: { from: number, to: number } | undefined

  $from.parent.forEach( node => {

    run = mark.isInSet( node.marks ) ? { from: run?.from ?? start, to: start + node.nodeSize } : undefined

    if ( run && run.from <= from && run.to >= to )
      range = { ...run, mark }

    start += node.nodeSize

  })

  return range

}

watch( isLinkOpen, async isOpen => {

  if ( !isOpen )
    return

  address.value = String( findRange().mark?.attrs.href ?? '' )
  problem.value = ''

  await nextTick()
  input.value?.focus()

})

/** @param words Text for a link where nothing is selected. Without it, the address is the text. */

function applyLink( words = address.value.trim()) {

  const { to, from, mark } = findRange()

  const href = completeLink( address.value )
  const type = schema.marks.link!

  if ( href && !isSafeLink( href )) {
    problem.value = LINK_HELP
    return
  }

  const { tr } = props.view.state

  if ( from !== to )
    tr.removeMark( from, to, type )

  // Without a selection, there is no text yet

  if ( href && from === to )
    tr.insert( from, schema.text( words, [ type.create({ href }) ]))
  else if ( href )
    tr.addMark( from, to, type.create({ href, title: mark?.attrs.title ?? null }))

  props.view.dispatch( tr )
  closeLink()

}

function removeLink() {

  address.value = ''
  applyLink()

}

function closeLink() {

  isLinkOpen.value = false
  props.view.focus()

}

// ---- [ IMAGES ]

const opened      = ref<'grid' | 'crop'>()
const description = ref( '' )
const words       = useTemplateRef<HTMLInputElement>( 'words' )

/** Whether the description may still be about the picture before this one. */

const mayBeOld = ref( false )

watch( image, node => {

  description.value = String( node?.attrs.alt ?? '' )
  mayBeOld.value    = false

}, { immediate: true })

/** Goes to what is in the picture. */

async function describe() {

  await nextTick()
  words.value?.focus({ preventScroll: true })

}

/** Asks whether the description fits the new picture. Selected, so typing replaces it. */

async function askAgain() {

  await nextTick()
  mayBeOld.value = true

  if ( isPhone.value )
    return

  await describe()
  words.value?.select()

}

/** Puts the picture into the text right away. What is in it can be said afterwards. */

function chooseImage( src: string ) {

  const isNew     = !image.value
  const isCropped = opened.value === 'crop'

  setImage({ src, alt: description.value })( props.view.state, props.view.dispatch )

  // A cropped picture still shows the same

  if ( !isNew && !isCropped && description.value )
    askAgain()

  if ( !isNew )
    return

  // The cursor is behind the new picture. With the picture selected, it can be described.

  const { tr, doc, selection } = props.view.state

  doc.nodesBetween( 0, selection.from, ( node, position ) => {
    if ( node.type === schema.nodes.image )
      tr.setSelection( NodeSelection.create( doc, position ))
  })

  props.view.dispatch( tr )

  if ( !isPhone.value )
    describe()

}

function saveDescription() {

  if ( image.value && description.value !== String( image.value.attrs.alt ?? '' ))
    setImage({ src: image.value.attrs.src, alt: description.value })( props.view.state, props.view.dispatch )

}

function closeImage() {

  saveDescription()
  props.view.focus()

}

defineExpose({ describe })

/** Leaving the toolbar for another place on the page is like leaving the text. */

function handleFocusOut( event: FocusEvent ) {

  const next = event.relatedTarget as Node | null

  // Another window is in front, such as the one to choose a file. The focus comes back here.

  if ( element.value?.contains( document.activeElement ))
    return

  if ( !element.value?.contains( next ) && !props.view.dom.contains( next ))
    emit( 'leave' )

}

</script>

<template>

  <Teleport to="body" :disabled="isInline">

    <div
      ref="element"
      class="alchemy-ui alchemy-text-toolbar"
      :class="{ 'al-is-inline': isInline }"
      role="toolbar"
      aria-label="Formatting"
      :style="style"
      @focusout="handleFocusOut"
    >

      <template v-if="image">

        <EditorButton icon="image" @mousedown.prevent @click="opened = 'grid'">Replace</EditorButton>

        <EditorButton v-if="canCrop( String( image.attrs.src ))" icon="crop" @mousedown.prevent @click="opened = 'crop'">Crop</EditorButton>

        <input
          ref="words"
          v-model="description"
          type="text"
          class="alchemy-field"
          aria-label="What is in the picture?"
          placeholder="What is in the picture?"
          @blur="saveDescription"
          @input="mayBeOld = false"
          @keydown.enter.prevent.stop="closeImage"
          @keydown.esc.prevent.stop="closeImage"
        >

        <EditorButton
          icon="bin"
          look="danger"
          label="Remove"
          @mousedown.prevent
          @click="run( deleteSelection )"
        />

        <OldWords v-if="mayBeOld" />

      </template>

      <template v-else-if="isLocked || isCode">

        <CodeTools v-if="isCode" :run="run" :apply="apply" :state="state" />

        <span v-else class="al-note">Only a developer can change this</span>

        <EditorButton icon="up" label="Write above it" @mousedown.prevent @click="run( addParagraph( true ))" />

        <EditorButton icon="down" label="Write below it" @mousedown.prevent @click="run( addParagraph( false ))" />

      </template>

      <!-- Where a link leads. Not a form, as it can be inside of one. -->

      <div
        v-else-if="isLinkOpen"
        class="al-link"
        role="group"
        aria-label="Link"
        @keydown.esc.prevent.stop="closeLink"
      >

        <LinkInput
          ref="input"
          v-model="address"
          is-chip
          label="Where it leads"
          :is-invalid="Boolean( problem )"
          @choose="page => applyLink( page.title )"
          @keydown.enter.prevent.stop="() => applyLink()"
        />

        <EditorButton icon="check" label="Done" @mousedown.prevent @click="() => applyLink()" />

        <EditorButton
          v-if="isActive( 'link' )"
          icon="bin"
          look="danger"
          label="Remove the link"
          @mousedown.prevent
          @click="removeLink"
        />

        <p v-if="problem" role="alert">{{ problem }}</p>

      </div>

      <!-- Buttons don't take the focus, so the selection in the text stays -->

      <template v-else>

        <EditorButton
          class="al-letter"
          label="Bold"
          :aria-pressed="isActive( 'strong' )"
          @mousedown.prevent
          @click="run( toggleMark( schema.marks.strong! ))"
        ><b>B</b></EditorButton>

        <EditorButton
          class="al-letter"
          label="Italic"
          :aria-pressed="isActive( 'em' )"
          @mousedown.prevent
          @click="run( toggleMark( schema.marks.em! ))"
        ><i>I</i></EditorButton>

        <EditorButton
          icon="link"
          label="Link"
          :aria-pressed="isActive( 'link' )"
          @mousedown.prevent
          @click="isLinkOpen = true"
        />

        <EditorButton
          icon="list"
          label="List"
          :aria-pressed="kind === 'bullet_list'"
          @mousedown.prevent
          @click="toggleKind( 'bullet_list' )"
        />

        <EditorButton
          v-if="isList"
          icon="numbers"
          label="Numbers"
          :aria-pressed="kind === 'ordered_list'"
          @mousedown.prevent
          @click="toggleKind( 'ordered_list' )"
        />

        <template v-if="!isSimple">

          <EditorButton
            class="al-letter"
            label="Heading"
            :aria-pressed="kind === 'heading-2'"
            @mousedown.prevent
            @click="toggleKind( 'heading-2' )"
          ><b>H</b></EditorButton>

          <EditorButton
            class="al-letter al-is-small"
            label="Smaller heading"
            :aria-pressed="kind === 'heading-3'"
            @mousedown.prevent
            @click="toggleKind( 'heading-3' )"
          ><b>H</b></EditorButton>

          <EditorButton
            icon="quote"
            label="Quote"
            :aria-pressed="kind === 'blockquote'"
            @mousedown.prevent
            @click="toggleKind( 'blockquote' )"
          />

          <EditorButton icon="image" label="Picture" @mousedown.prevent @click="opened = 'grid'" />

        </template>

      </template>

      <ImageDialog
        v-if="opened"
        :path="String( image?.attrs.src ?? '' )"
        :is-cropping="opened === 'crop'"
        @choose="chooseImage"
        @close="opened = undefined"
      />

    </div>

  </Teleport>

</template>

<style scoped>

.alchemy-text-toolbar,
.al-link {
  display: flex;
  align-items: center;
}

.alchemy-text-toolbar:has(.alchemy-old-words) {
  flex-wrap: wrap;
}

.alchemy-text-toolbar {
  position: fixed;
  z-index: 2147482999;
  width: max-content;
  max-width: calc(100vw - 24px);
  padding: 3px;
  border: 1px solid var(--al-pop);
  border-radius: 12px;
  background: var(--al-paper);
  box-shadow: 0 6px 20px rgb(28 26 39 / 12%);
}

.alchemy-text-toolbar.al-is-inline {
  position: static;
  width: auto;
  max-width: 100%;
  margin: 0 -7px;
  padding: 0;
  border: 0;
  background: none;
  box-shadow: none;
}

.al-link {
  flex-wrap: wrap;
}

.al-letter {
  width: 32px;
  padding: 0;
  font-size: 15px;
}

.al-letter i {
  font-family: Georgia, serif;
}

.al-letter.al-is-small {
  font-size: 12px;
}

.alchemy-button[aria-pressed='true'] {
  background: var(--al-hover);
  color: var(--al-accent);
}

.al-note {
  padding: 0 10px;
  color: var(--al-mute);
}

.alchemy-text-toolbar > :deep(.alchemy-field) {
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

.alchemy-text-toolbar > :deep(.al-is-language) {
  flex-basis: 96px;
  width: 96px;
  border-left-width: 0;
}

.alchemy-text-toolbar > :deep(.alchemy-field:focus-visible) {
  outline-offset: -2px;
}

p {
  flex-basis: 100%;
  max-width: 260px;
  margin: 0;
  padding: 0 12px 8px;
  color: var(--al-red);
  font-size: 12px;
  line-height: 16px;
}

/* Everything in reach of the thumb, also where there is much to choose from */

@media (max-width: 640px) {

  .alchemy-text-toolbar:not(.al-is-inline) {
    max-width: calc(100vw - 32px);
    overflow-x: auto;
  }

  .alchemy-text-toolbar:has(.al-link) {
    overflow: visible;
  }

  .al-letter {
    width: 44px;
  }

  .alchemy-text-toolbar > :deep(.alchemy-field) {
    flex-basis: 90px;
    height: 44px;
  }

}

</style>
