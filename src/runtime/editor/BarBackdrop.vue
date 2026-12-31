<script setup lang="ts">

import { onMounted, onBeforeUnmount, useTemplateRef } from 'vue'

import { isEditMode } from '../shared/mode'
import { isBarOpen, openPanel } from './panels'

/**
 * Continues the bar behind the buttons of Safari on an iPhone. Nothing that is fixed to the screen gets there, only
 * the page itself, so this is a part of the page.
 */

const element = useTemplateRef<HTMLElement>( 'element' )

let observer: ResizeObserver | undefined

/** As high as the page, measured without this in it, or the page could never get shorter again. */

function fitPage() {

  if ( !element.value )
    return

  element.value.style.display = 'none'

  const height = document.documentElement.scrollHeight

  element.value.style.display = ''
  element.value.style.setProperty( '--al-page', `${height}px` )

}

onMounted(() => {

  fitPage()

  observer = new ResizeObserver( fitPage )
  observer.observe( document.body )

})

onBeforeUnmount(() => observer?.disconnect())

</script>

<template>

  <div
    ref="element"
    class="alchemy-ui al-backdrop"
    :class="{ 'al-is-open': isBarOpen, 'al-is-wide': isBarOpen && openPanel, 'al-is-editing': isEditMode }"
    aria-hidden="true"
  />

</template>

<style scoped>

/* Moves together with the bar, see EditorBar */

.al-backdrop {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 2147482999;
  box-sizing: border-box;
  width: 0;
  height: 0;
  background: linear-gradient(to left, var(--al-shade) 48px, var(--al-paper) 48px);
  pointer-events: none;
  transition: width 0.32s cubic-bezier(0.2, 0.8, 0.2, 1), height 0s 0.32s;
}

/* The end of the page stops above the buttons, so this goes on for as long as they are high */

.al-is-open {
  width: 49.5px;
  height: calc(var(--al-page) + 120px);
  border-left: 1.5px solid var(--al-edge);
  transition-delay: 0s;
}

.al-is-wide {
  width: calc(min(380px, 100vw - 88px) + 49.5px);
}

.al-is-editing {
  border-color: #6d5ae6;
}

</style>
