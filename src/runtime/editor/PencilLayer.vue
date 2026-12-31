<script setup lang="ts">

import { pencils } from './pencils'
import { onMounted, shallowRef, onBeforeUnmount } from 'vue'

/** Older browsers can't tie one element to another. There, the outline has to be enough. */

const canFollow = CSS.supports( 'position-anchor', '--field' )

const pointed = shallowRef<Element | null>()
const focused = shallowRef<Element | null>()

function findField( event: Event ) {

  return event.target instanceof Element ? event.target.closest( '.alchemy-spot' ) : null

}

const handlePoint = ( event: Event ) => pointed.value = findField( event )
const handleFocus = ( event: Event ) => focused.value = findField( event )
const handleBlur  = () => focused.value = null

onMounted(() => {
  document.addEventListener( 'pointerover', handlePoint )
  document.addEventListener( 'focusin', handleFocus )
  document.addEventListener( 'focusout', handleBlur )
})

onBeforeUnmount(() => {
  document.removeEventListener( 'pointerover', handlePoint )
  document.removeEventListener( 'focusin', handleFocus )
  document.removeEventListener( 'focusout', handleBlur )
})

</script>

<template>

  <template v-if="canFollow">

    <!-- Not in the way of who is typing -->

    <span
      v-for="[ field, name ] in pencils"
      v-show="field !== focused"
      :key="name"
      class="alchemy-pencil"
      aria-hidden="true"
      :class="{
        'al-is-low':     field.closest( '.alchemy-item' ),
        'al-is-inside':  field.tagName === 'IMG',
        'al-is-pointed': field === pointed
      }"
      :style="{ positionAnchor: name }"
    />

  </template>

</template>

<style scoped>

/* Pale, but always there, so the ones further down the page have one too. Far to the left while the field has no
   place on the page, or says "Not translated yet" in the same corner. */

.alchemy-pencil {
  --out: 11px;

  position: absolute;
  right: max(2px, anchor(right, 200vw) - var(--out));
  top: calc(anchor(top, 0px) - var(--out));
  z-index: 1;
  box-sizing: border-box;
  width: 18px;
  height: 18px;
  border: 1px solid #b8adff;
  border-radius: 50%;
  background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%235b48d6' stroke-width='2.2' stroke-linejoin='round'%3E%3Cpath d='M4 20l1-4L16 5l3 3L8 19z'/%3E%3C/svg%3E") center / 11px no-repeat;
  opacity: var(--al-light, 40%);
  pointer-events: none;
  position-visibility: anchors-visible;
}

/* The corner above has the dots of the list */

.al-is-low {
  top: auto;
  bottom: calc(anchor(bottom, 0px) - var(--out));
}

.al-is-inside {
  --out: -8px;
}

.al-is-pointed {
  opacity: 1;
}

</style>
