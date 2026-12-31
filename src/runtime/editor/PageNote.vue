<script setup lang="ts">

import { isPhone } from './theme'
import { openPanel } from './panels'
import { findNearestSpot, isInForm } from './spots'
import { steps, currentStep, endSteps, finishStep } from './steps'
import { ref, computed, onMounted, useTemplateRef, onBeforeUnmount } from 'vue'

import {
  holdNote,
  lastChange,
  isNoteShown,
  releaseNote,
  toggleChange,
  handleUndoKeys
} from './undo'

import EditorIcon from './EditorIcon.vue'

/** A small note above a field on the page: about the change that was just made, or about what to do there. */

const GAP  = 9
const EDGE = 6

const STEP_NAMES = {
  fill:      'Fill this in',
  link:      'Fix this link',
  describe:  'Describe it',
  translate: 'Translate this'
}

const element  = useTemplateRef<HTMLElement>( 'element' )
const isPlaced = ref( false )
const position = ref({ top: '0px', left: '0px' })

// While someone goes from one text to the next, a note about the last one would only be in the way

const target    = computed(() => currentStep.value ?? ( isNoteShown.value ? lastChange.value : undefined ))
const isLast    = computed(() => steps.value?.index === ( steps.value?.items.length ?? 0 ) - 1 )
const stepLabel = computed(() => {

  const { index = 0, items = [] } = steps.value ?? {}

  return items.length > 1 ? `${index + 1} of ${items.length}` : items[0]?.note ?? STEP_NAMES[items[0]?.kind ?? 'fill']

})

// ---- [ PLACE ]

function findAnchor() {

  const anchor = target.value && findNearestSpot( target.value.reference, target.value.field )

  // A form has a note of its own

  return anchor && !isInForm( anchor ) ? anchor : undefined

}

/** Finds how much of the page is in sight. An open panel covers a part of it, and on a phone nearly all. */

function getVisibleWidth() {

  const bar = openPanel.value && !isPhone.value ? document.querySelector( '.alchemy-bar' ) : undefined

  return bar?.getBoundingClientRect().left ?? document.documentElement.clientWidth

}

let marked: HTMLElement | undefined

/** Hides the words "Not translated yet" while the note takes their place. */

function markAnchor( anchor?: HTMLElement ) {

  if ( anchor === marked )
    return

  marked?.removeAttribute( 'data-alchemy-noted' )
  anchor?.setAttribute( 'data-alchemy-noted', '' )
  marked = anchor

}

/** Stays above the end of the field, or its start when it is narrow. When its top is out of sight, it stays at the edge of the screen. */

function place() {

  const anchor = findAnchor()

  isPlaced.value = Boolean( anchor )
  markAnchor( anchor )

  if ( !anchor || !element.value )
    return

  const { width, height } = element.value.getBoundingClientRect()

  const rect   = anchor.getBoundingClientRect()
  const screen = getVisibleWidth()
  const above  = rect.top - GAP - height
  const top    = above >= EDGE || rect.bottom < 0 ? above : Math.min( EDGE, rect.bottom + GAP )
  const start  = Math.max( rect.right + EDGE - width, rect.left - EDGE )
  const left   = Math.max( EDGE, Math.min( start, screen - EDGE - width ))

  const next = { top: `${Math.round( clearPopover( top, left, width, height ) + window.scrollY )}px`, left: `${Math.round( left + window.scrollX )}px` }

  if ( next.top !== position.value.top || next.left !== position.value.left )
    position.value = next

}

/** What is open for a tall image can be above it too. The note then goes above that, or below it near the top of the screen. */

function clearPopover( top: number, left: number, width: number, height: number ) {

  const other = document.querySelector( '.alchemy-popover' )?.getBoundingClientRect()

  if ( !other || left >= other.right || left + width <= other.left || top >= other.bottom || top + height <= other.top )
    return top

  const above = other.top - EDGE - height

  return above >= EDGE ? above : other.bottom + EDGE

}

let frame = 0

/** The page can move at any time, such as when an image arrives. */

function follow() {

  if ( target.value || isPlaced.value )
    place()

  frame = requestAnimationFrame( follow )

}

// ---- [ KEYS AND CLICKS ]

function handleKey( event: KeyboardEvent ) {

  handleUndoKeys( event )

  if ( !steps.value )
    return

  if ( event.key === 'Escape' )
    endSteps()

  if ( event.key === 'Enter' && isFinishing( event ))
    finishStep()

}

/** In long text, Enter starts a new line. */

function isFinishing({ target, metaKey, ctrlKey }: KeyboardEvent ) {

  const field  = target as Element
  const isLong = field.matches( 'textarea, [aria-multiline="true"]' )

  return ( field === findAnchor() || ( field.matches( 'input, textarea' ) && field.closest( '.alchemy-popover' ))) && ( !isLong || metaKey || ctrlKey )

}

/** A click on something else on the page means that they are doing something else now. */

function handlePointerDown( event: PointerEvent ) {

  const clicked = event.target as Element

  if ( steps.value && !clicked.closest( '.alchemy-ui' ) && !findAnchor()?.contains( clicked ))
    endSteps()

}

onMounted(() => {

  document.addEventListener( 'keydown', handleKey )
  document.addEventListener( 'pointerdown', handlePointerDown )

  follow()

})

onBeforeUnmount(() => {

  markAnchor()
  cancelAnimationFrame( frame )
  document.removeEventListener( 'keydown', handleKey )
  document.removeEventListener( 'pointerdown', handlePointerDown )

})

</script>

<template>

  <!-- A click must not take the cursor out of the text -->

  <div
    v-if="target"
    ref="element"
    class="alchemy-ui alchemy-page-note"
    :style="{ ...position, visibility: isPlaced ? undefined : 'hidden' }"
    @mousedown.prevent
  >

    <!-- What to do -->

    <div v-if="currentStep" :key="steps!.index" class="al-note al-is-step" role="status">

      {{ stepLabel }}

      <button type="button" :title="isLast ? 'Done' : 'Next'" :aria-label="isLast ? 'Done' : 'Next'" @click="finishStep">

        <EditorIcon :name="isLast ? 'check' : 'right'" :size="16" />

      </button>

    </div>

    <!-- What was done -->

    <div v-else-if="lastChange" class="al-note" role="status" @pointerenter="holdNote" @pointerleave="releaseNote">

      {{ lastChange.isUndone ? 'Undone' : 'Saved' }}

      <button type="button" @click="toggleChange">

        <EditorIcon :name="lastChange.isUndone ? 'redo' : 'undo'" :size="15" />

        {{ lastChange.isUndone ? 'Redo' : 'Undo' }}

      </button>

    </div>

  </div>

</template>

<style scoped>

.alchemy-page-note {
  position: absolute;
  z-index: 2147482997;
  width: max-content;
}

.al-note {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 2px 2px 2px 11px;
  border: 1px solid var(--al-pop);
  border-radius: 9px;
  background: var(--al-paper);
  box-shadow: 0 4px 14px rgb(28 26 39 / 12%);
  color: var(--al-mute);
  font: 500 13px/1 system-ui, sans-serif;
  white-space: nowrap;
  animation: alchemy-note 0.18s ease-out;
}

/* The colours of a missing translation, in the light and in the dark */

.al-is-step {
  padding: 0 0 0 10px;
  border: 0;
  border-radius: 8px;
  background: #fdf1df;
  color: #7a4705;
}

@keyframes alchemy-note {

  from {
    opacity: 0;
    transform: translateY(4px);
  }

}

button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  height: 28px;
  min-height: 0;
  margin: 0;
  padding: 0 9px;
  border: 0;
  border-radius: 7px;
  background: none;
  box-shadow: none;
  color: var(--al-accent);
  font: 600 13px/1 system-ui, sans-serif;
  letter-spacing: normal;
  text-transform: none;
  cursor: pointer;
}

button:hover {
  background: var(--al-hover);
}

button:focus-visible {
  outline: 2px solid #6d5ae6;
}

.al-is-step button {
  width: 28px;
  padding: 0;
  color: inherit;
}

.al-is-step button:hover {
  background: rgb(122 71 5 / 12%);
}

@media (max-width: 640px) {

  button {
    height: 44px;
    padding: 0 14px;
  }

  .al-is-step button {
    width: 44px;
  }

}

@media (prefers-reduced-motion: reduce) {

  .al-note {
    animation: none;
  }

}

</style>
