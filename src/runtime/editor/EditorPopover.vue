<script setup lang="ts">

import {
  ref,
  watch,
  computed,
  onMounted,
  useTemplateRef,
  onBeforeUnmount
} from 'vue'

import { isPhone, keyboard } from './theme'
import { settle, hasUnsaved, openControl } from './state'

const props = defineProps<{
  label:       string
  /** The element it belongs to. It gets the focus back afterwards. */
  anchor:      HTMLElement
  /** On a phone, it stays at the bottom of the screen. */
  isDocked?:   boolean
  /** Lines up with the end of the element, not with its start. */
  isAtEnd?:    boolean
  /** Shown while someone types in the element itself, which keeps the focus. */
  isAttached?: boolean
}>()

const emit = defineEmits<{
  close: []
}>()

/** Distance to the element, and to the edges of the screen. */

const GAP = 12

const key      = Symbol( 'popover' )
const element  = useTemplateRef<HTMLElement>( 'element' )
const position = ref({ top: '0px', left: '0px' })

const isAtBottom = computed(() => Boolean( props.isDocked ) && isPhone.value )
const style      = computed(() => isAtBottom.value ? { bottom: `${keyboard.value + 13}px` } : position.value )

// ---- [ PLACE ]

/** Places it below its element, or above near the end of the page. */

function place() {

  if ( !element.value )
    return

  const { width, height } = element.value.getBoundingClientRect()

  const rect    = props.anchor.getBoundingClientRect()
  const screen  = document.documentElement.clientWidth
  const isAbove = rect.bottom + GAP + height > window.innerHeight && rect.top > height + GAP
  const top     = isAbove ? rect.top - GAP - height : rect.bottom + GAP
  const left    = props.isAtEnd ? rect.right - width : rect.left

  const next = {
    top:  `${Math.round( top + window.scrollY )}px`,
    left: `${Math.round( Math.max( GAP, Math.min( left, screen - width - GAP )) + window.scrollX )}px`
  }

  if ( next.top !== position.value.top || next.left !== position.value.left )
    position.value = next

}

let frame = 0

/** The element can move at any time, such as when a list gets another order or an image arrives. */

function follow() {

  if ( !isAtBottom.value )
    place()

  frame = requestAnimationFrame( follow )

}

// ---- [ OPENING AND CLOSING ]

/** A click elsewhere saves what is in it, and closes it when that worked. */

async function handlePointerDown( event: PointerEvent ) {

  const target = event.target as Element

  if ( element.value?.contains( target ) || target.closest( '.alchemy-status' ) || ( props.isAttached && props.anchor.contains( target )))
    return

  await settle()

  if ( !hasUnsaved())
    emit( 'close' )

}

// Only one is open at a time

watch( openControl, current => {

  if ( current !== key )
    emit( 'close' )

})

onMounted(() => {

  openControl.value = key

  document.addEventListener( 'pointerdown', handlePointerDown )

  place()
  follow()

  if ( props.isAttached )
    return

  // A field would open the keyboard of a phone, so a button comes first

  if ( !element.value?.contains( document.activeElement ))
    element.value?.querySelector<HTMLElement>( 'button:enabled, input' )?.focus({ preventScroll: true })

  // After it got its place

  requestAnimationFrame(() => element.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))

})

onBeforeUnmount(() => {

  cancelAnimationFrame( frame )
  document.removeEventListener( 'pointerdown', handlePointerDown )

  if ( openControl.value === key )
    openControl.value = undefined

  // Keyboard users continue where they were

  if ( !props.isAttached && element.value?.contains( document.activeElement ))
    props.anchor.focus({ preventScroll: true })

})

</script>

<template>

  <Teleport to="body">

    <div
      ref="element"
      class="alchemy-ui alchemy-popover"
      role="dialog"
      :class="{ 'al-is-docked': isAtBottom }"
      :style="style"
      :aria-label="label"
      @keydown.esc="emit( 'close' )"
    >
      <slot />
    </div>

  </Teleport>

</template>

<style scoped>

.alchemy-popover {
  position: absolute;
  z-index: 2147482999;
  width: max-content;
  max-width: calc(100vw - 24px);
  padding: 3px;
  border: 1px solid var(--al-pop);
  border-radius: 12px;
  background: var(--al-paper);
  box-shadow: 0 6px 20px rgb(28 26 39 / 12%);
  scroll-margin: 12px;
}

.al-is-docked {
  position: fixed;
  left: 16px;
  max-width: calc(100vw - 32px);
}

</style>
