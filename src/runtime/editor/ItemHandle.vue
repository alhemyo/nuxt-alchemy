<script setup lang="ts">

import { ref, onMounted, useTemplateRef, onBeforeUnmount } from 'vue'

import PageButton from './PageButton.vue'

/** The dots in the corner of an item. A click shows what can be done with it, and dragging moves it. */

defineProps<{
  title:   string
  canDrag: boolean
  isOpen:  boolean
}>()

const emit = defineEmits<{
  open:      [ button: HTMLElement ]
  dragstart: [ event: DragEvent ]
}>()

/** Smaller items would be covered, so the dots stay outside of their corner. */

const MIN_WIDTH  = 140
const MIN_HEIGHT = 44

const button  = useTemplateRef( 'button' )
const isSmall = ref( false )

function handleDrag( event: DragEvent ) {

  const item = button.value?.$el.parentElement as HTMLElement

  event.dataTransfer?.setDragImage( item, item.offsetWidth - 14, 14 )
  emit( 'dragstart', event )

}

// Its texts and pictures may still be loading

let observer: ResizeObserver | undefined

onMounted(() => {

  const dots = button.value!.$el as HTMLElement
  const item = dots.parentElement!

  observer = new ResizeObserver(() => {

    // On a phone, the dots of a small item are a part of its width

    const space = getComputedStyle( dots ).position === 'static' ? dots.offsetWidth : 0

    isSmall.value = item.offsetWidth - space < MIN_WIDTH || item.offsetHeight < MIN_HEIGHT

  })

  observer.observe( item )

})

onBeforeUnmount(() => observer?.disconnect())

</script>

<template>

  <!-- The page may do something else with a click, such as follow a link around the item -->

  <PageButton
    ref="button"
    icon="dots"
    class="alchemy-handle"
    aria-haspopup="dialog"
    :class="{ 'al-is-small': isSmall }"
    :label="`Options for ${title}`"
    :draggable="canDrag"
    :aria-expanded="isOpen"
    @click.prevent.stop="( event: MouseEvent ) => emit( 'open', event.currentTarget as HTMLElement )"
    @dragstart.stop="handleDrag"
  />

</template>

<style>

/* Not scoped, as the item around it belongs to the project */

:where(.alchemy-item) {
  position: relative;
}

.alchemy-item > .alchemy-handle {
  position: absolute;
  top: 6px;
  right: 0;
  z-index: 2;
  opacity: 0;
}

.alchemy-item > .alchemy-handle.al-is-small {
  top: -14px;
  right: -14px;
}

.alchemy-item:hover > .alchemy-handle,
.alchemy-item > .alchemy-handle:focus-visible,
.alchemy-item > .alchemy-handle[aria-expanded='true'] {
  opacity: 1;
}

/* Without a mouse, nothing can be hovered */

@media (hover: none), (max-width: 640px) {

  .alchemy-item > .alchemy-handle {
    opacity: 1;
  }

  /* There, the dots are always visible, so they go between the items instead of covering them */

  .alchemy-item > .alchemy-handle:not(.al-is-small) {
    top: -22px;
    right: -8px;
  }

  .alchemy-item > .alchemy-handle.al-is-small {
    position: static;
    display: inline-grid;
    margin: -12px -8px;
    vertical-align: middle;
  }

}

</style>
