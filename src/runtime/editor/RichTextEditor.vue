<script setup lang="ts">

import { SAMPLE, hasLooks, readLooks } from './looks'
import { keymap } from 'prosemirror-keymap'
import { EditorView } from 'prosemirror-view'
import { usePencil } from './pencils'
import { OPEN_EVENT } from './steps'
import { reportSave } from './state'
import { findImages, uploadImage } from './images'
import { history, redo, undo } from 'prosemirror-history'
import { Selection, EditorState, NodeSelection } from 'prosemirror-state'
import { baseKeymap, toggleMark, chainCommands } from 'prosemirror-commands'
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list'

import {
  colorCode,
  leaveCode,
  startCode,
  indentCode,
  dropEmptyCode
} from './code-blocks'

import {
  schema,
  findCue,
  setImage,
  LOCKED_BLOCK,
  simpleParser,
  getSelectedImage,
  protectLockedParts
} from './rich-text'

import {
  ref,
  watch,
  nextTick,
  onMounted,
  shallowRef,
  useTemplateRef,
  onBeforeUnmount,
  shallowReactive
} from 'vue'

import ContentRenderer from '#alchemy/renderer'
import RichTextToolbar from './RichTextToolbar.vue'

import type { Command } from 'prosemirror-state'
import type { OpenDetail } from './steps'
import type { NodeViewConstructor } from 'prosemirror-view'
import type { PageNode, CodeColors, BlockContent } from '../types'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  as?:        string
  label:      string
  content:    BlockContent
  /** Of each code block, in the order of the text. */
  colors?:    CodeColors[]
  /** What the parts of a developer look like, by their key. */
  locked?:    Record<string, PageNode[]>
  /** The bar is a part of the form, not above the text. */
  isInline?:  boolean
  /** A field has no headings, no quotes, no code and no images. */
  isSimple?:  boolean
  isInvalid?: boolean
}>()

const emit = defineEmits<{
  ready:  []
  leave:  []
  cancel: []
  change: [ content: BlockContent, isChanged: boolean ]
}>()

const view      = shallowRef<EditorView>()
const state     = shallowRef<EditorState>()
const sample    = useTemplateRef<HTMLElement>( 'sample' )
const element   = useTemplateRef<HTMLElement>( 'element' )
const toolbar   = useTemplateRef( 'toolbar' )

usePencil( element )
const places    = shallowReactive( new Map<string, HTMLElement>())
const isReady   = ref( hasLooks())
const isFocused = ref( false )

const isLinkOpen = ref( false )

let isRefused = false

// ---- [ KEYS ]

const { list_item: listItem, hard_break: hardBreak } = schema.nodes

const addBreak: Command = ( state, dispatch ) => {

  if ( !state.selection.$from.parent.type.contentMatch.matchType( hardBreak! ))
    return false

  dispatch?.( state.tr.replaceSelectionWith( hardBreak!.create()).scrollIntoView())

  return true

}

function openLink() {

  isLinkOpen.value = true

  return true

}

function cancel() {

  emit( 'cancel' )

  return true

}

const keys = keymap({
  'Tab':         chainCommands( indentCode( false ), sinkListItem( listItem! )),
  'Shift-Tab':   chainCommands( indentCode( true ), liftListItem( listItem! )),
  'Mod-b':       toggleMark( schema.marks.strong! ),
  'Mod-i':       toggleMark( schema.marks.em! ),
  'Mod-k':       openLink,
  'Mod-z':       undo,
  'Mod-y':       redo,
  'Mod-Shift-z': redo,
  'Shift-Enter': addBreak,
  'Escape':      cancel,
  'ArrowDown':   leaveCode,
  'Backspace':   chainCommands( dropEmptyCode, baseKeymap.Backspace! ),
  'Enter':       chainCommands(( ...rest ) => !props.isSimple && startCode( ...rest ), splitListItem( listItem! ), baseKeymap.Enter! )
})

// ---- [ LOCKED PARTS ]

/** Makes room for a part of a developer. Vue fills it with what is on the page. */

const createLocked: NodeViewConstructor = node => {

  const dom = document.createElement( 'div' )
  const key = String( node.attrs.key )

  dom.className = 'alchemy-locked-block'
  dom.contentEditable = 'false'
  places.set( key, dom )

  return {
    dom,
    destroy:        () => void ( places.get( key ) === dom && places.delete( key )),
    ignoreMutation: () => true,

    // What a visitor can fill in keeps working

    stopEvent:      event => ( event.target as Element ).closest( 'input, select, textarea, button' ) !== null
  }

}

function reportRefused() {

  isRefused = true
  reportSave( 'error', 'This includes a part that only a developer can change. Select the text next to it.' )

}

// ---- [ IMAGES ]

/** Uploads images that were pasted or dropped, and adds them at the cursor. */

async function addImages( files: File[] ) {

  reportSave( 'saving', 'Uploading…' )

  try {

    for ( const file of files ) {

      const src = await uploadImage( file )

      if ( !view.value )
        return

      setImage({ src, alt: '' })( view.value.state, view.value.dispatch )

    }

    reportSave( 'idle' )
    view.value?.focus()

  }
  catch ( error ) {

    reportSave( 'error', ( error as Error ).message )

  }

}

function handlePaste( _: EditorView, event: ClipboardEvent ) {

  const files = findImages( event.clipboardData?.files )

  // Office programs add a picture of the text they copy

  if ( props.isSimple || !files.length || event.clipboardData?.getData( 'text/plain' ))
    return false

  addImages( files )

  return true

}

function handleDrop( current: EditorView, event: DragEvent ) {

  const files = findImages( event.dataTransfer?.files )
  const place = current.posAtCoords({ top: event.clientY, left: event.clientX })

  if ( props.isSimple || !files.length || !place )
    return false

  event.preventDefault()
  current.dispatch( current.state.tr.setSelection( Selection.near( current.state.doc.resolve( place.pos ))))
  addImages( files )

  return true

}

// ---- [ LIFE ]

function createState() {

  const doc = schema.nodeFromJSON( props.content.content?.length ? props.content : { type: 'doc', content: [ { type: 'paragraph' } ] })

  return EditorState.create({ doc, plugins: [ keys, keymap( baseKeymap ), history(), colorCode( props.colors ?? [] ), protectLockedParts( reportRefused ) ] })

}

/** Selects a part of the text, and opens what can be done with it. */

async function openCue( current: EditorView, { cue, index }: NonNullable<OpenDetail> = {}) {

  current.focus()
  current.dispatch( current.state.tr.setSelection( findCue( current.state.doc, cue, index )))

  if ( !cue )
    return

  const { node }  = current.domAtPos( current.state.selection.from )
  const { state } = current

  const place = node instanceof Element ? node : node.parentElement

  place?.scrollIntoView({ block: 'center' })

  await nextTick()

  if ( getSelectedImage( state ))
    toolbar.value?.describe()
  else if ( state.doc.rangeHasMark( state.selection.from, state.selection.to, schema.marks.link! ))
    isLinkOpen.value = true

}

/** Shows the content again as it was given. */

function reset() {

  view.value?.updateState( createState())
  state.value = view.value?.state

}

function start() {

  const current = new EditorView({ mount: element.value! }, {
    state:     createState(),
    nodeViews: { [LOCKED_BLOCK]: createLocked },
    handleDrop,
    handlePaste,

    ...props.isSimple && { clipboardParser: simpleParser },

    attributes: ({ doc }) => ({
      'role':           'textbox',
      'aria-label':     props.label,
      'aria-invalid':   String( Boolean( props.isInvalid )),
      'aria-multiline': 'true',
      ...doc.childCount === 1 && doc.firstChild!.isTextblock && !doc.firstChild!.content.size && { 'data-empty': '' }
    }),

    dispatchTransaction( transaction ) {

      const next = current.state.apply( transaction )

      current.updateState( next )
      state.value = next

      if ( !transaction.docChanged || next.doc.eq( transaction.before ))
        return

      if ( isRefused )
        reportSave( 'idle' )

      isRefused = false
      emit( 'change', next.doc.toJSON() as BlockContent, !next.doc.eq( createState().doc ))

    },

    handleDOMEvents: {

      // Something to do in this text was chosen in the list

      [OPEN_EVENT]: ( opened, event ) => {
        openCue( opened, ( event as unknown as CustomEvent<OpenDetail> ).detail )
      },

      focus: () => void ( isFocused.value = true ),
      blur:  ( _, event ) => {

        // Another window is in front, or a button of the bar was used. The text is still the current one.

        if ( document.activeElement !== element.value && !( event.relatedTarget as Element | null )?.closest( '.alchemy-text-toolbar' ))
          leave()

      }
    }
  })

  view.value  = current
  state.value = current.state

  emit( 'ready' )

}

function leave() {

  isFocused.value  = false
  isLinkOpen.value = false

  // Nothing stays selected, so the bar of another text can't be mistaken for this one

  if ( view.value && view.value.state.selection instanceof NodeSelection )
    view.value.dom.querySelector( '.ProseMirror-selectednode' )?.classList.remove( 'ProseMirror-selectednode' )

  emit( 'leave' )

}

onMounted( async () => {

  if ( !isReady.value )
    await readLooks(() => sample.value )

  isReady.value = true

  if ( element.value )
    start()

})

onBeforeUnmount(() => {

  const current = view.value

  view.value = undefined
  current?.destroy()

})

// Attributes are only read again when asked to

watch(() => [ props.isInvalid, props.label ], () => view.value?.setProps({}), { flush: 'post' })

defineExpose({
  reset,
  hasFocus: () => isFocused.value,
  blur:     () => {
    view.value?.dom.blur()
    leave()
  },
  focus:    () => view.value?.focus()
})

</script>

<template>

  <RichTextToolbar
    v-if="view && state && ( isFocused || isInline )"
    ref="toolbar"
    v-model:is-link-open="isLinkOpen"
    :view="view"
    :state="state"
    :is-inline="isInline"
    :is-simple="isSimple"
    @leave="leave"
  />

  <component
    :is="as ?? 'div'"
    v-show="view"
    ref="element"
    v-bind="$attrs"
    class="alchemy-rich-text"
    :class="{ 'alchemy-spot': !isInline }"
  />

  <!-- What only a developer can change, in its place inside the text -->

  <Teleport v-for="[ key, place ] in places" :key="key" :to="place">

    <ContentRenderer v-if="locked?.[key]" class="alchemy-locked-content" :value="{ body: { type: 'root', children: locked[key] } }" />

    <span v-else class="alchemy-locked-part">Set by a developer</span>

  </Teleport>

  <div v-if="!isReady" ref="sample" hidden><ContentRenderer :value="SAMPLE" /></div>

</template>

<style>

/* Not scoped, as the text inside is made by the editor and not by Vue */

.alchemy-rich-text {
  position: relative;
  cursor: text;
  white-space: pre-wrap;
  word-wrap: break-word;
}

.alchemy-rich-text [data-tight] > li > p {
  margin: 0;
}

/* The space for the cursor is there, so the hint must not take any */

.alchemy-rich-text[data-empty] > :first-child::before {
  float: left;
  height: 0;
  content: 'Write here';
  opacity: 0.5;
  pointer-events: none;
}

.alchemy-rich-text pre[data-name]::before {
  display: block;
  margin-bottom: 0.75em;
  content: attr(data-name);
  opacity: 0.6;
}

.alchemy-rich-text img {
  max-width: 100%;
  height: auto;
}

.alchemy-rich-text img.ProseMirror-selectednode {
  outline: 3px solid #6d5ae6;
  outline-offset: 2px;
}

.alchemy-locked-block {
  cursor: default;
  outline: 1px dashed rgb(120 120 130 / 40%);
  outline-offset: 3px;
  white-space: normal;
}

.alchemy-locked-block.ProseMirror-selectednode {
  outline: 2px solid #77718f;
}

.alchemy-locked-content {
  display: contents;
}

.alchemy-locked-part {
  padding: 1px 6px;
  border-radius: 5px;
  background: rgb(109 90 230 / 14%);
  cursor: not-allowed;
}

</style>
