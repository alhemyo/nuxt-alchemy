<script setup lang="ts">

import { ref, onMounted, useTemplateRef } from 'vue'

/** A window in front of the page, for choosing among many things. */

defineProps<{
  label:    string
  /** Whether files can be dropped into it now. */
  canDrop?: boolean
}>()

const emit = defineEmits<{
  /** Esc was pressed. It goes one step back at a time. */
  back:  []
  drop:  [ files: FileList | undefined ]
  close: []
}>()

const element = useTemplateRef<HTMLDialogElement>( 'element' )
const isOver  = ref( false )

/** Whether a click started beside the window. Selecting text can end there too, which must not close it. */

const isBeside = ref( false )

function handleDrop( event: DragEvent ) {

  isOver.value = false
  emit( 'drop', event.dataTransfer?.files )

}

// The window itself gets the focus, as the search would open the keyboard of a phone

onMounted(() => {

  element.value?.showModal()
  element.value?.focus()

})

defineExpose({
  focus:  () => element.value?.focus(),
  /** Gives the focus back to where it was, so the text or form behind it isn't left. */
  close:  () => element.value?.close(),
  isOpen: () => Boolean( element.value?.open )
})

</script>

<template>

  <!--
    A place of its own in front of everything, which also keeps the keyboard inside. What is around it on the page
    must not hear its keys and clicks.
  -->

  <dialog
    ref="element"
    class="alchemy-dialog"
    :class="{ 'al-is-over': isOver }"
    tabindex="-1"
    :aria-label="label"
    @cancel.prevent="emit( 'back' )"
    @keydown.stop
    @keydown.esc.prevent.stop="emit( 'back' )"
    @mousedown.stop
    @pointerdown="event => isBeside = event.target === element"
    @click.self="isBeside && emit( 'close' )"
    @drop.prevent="handleDrop"
    @dragover.prevent="isOver = Boolean( canDrop )"
    @dragleave.self="isOver = false"
  >

    <!-- The rest of the window, so a click beside it can be told apart -->

    <div class="al-content">
      <slot />
    </div>

  </dialog>

</template>

<style scoped>

.alchemy-dialog {
  position: fixed;
  inset: 0;
  width: min(960px, calc(100vw - 48px));
  max-width: none;
  height: min(660px, calc(100dvh - 48px));
  max-height: none;
  margin: auto;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 14px;
  background: var(--al-paper);
  box-shadow: 0 24px 70px rgb(20 18 28 / 35%);
  color: var(--al-ink);
  font: 400 var(--al-text)/20px system-ui, sans-serif;
  text-align: left;
  white-space: normal;
  cursor: default;
  visibility: visible;
}

.alchemy-dialog::backdrop {
  background: rgb(20 18 28 / 50%);
}

.alchemy-dialog:focus {
  outline: none;
}

.al-is-over {
  box-shadow: 0 0 0 3px #6d5ae6, 0 24px 70px rgb(20 18 28 / 35%);
}

.al-content {
  display: flex;
  flex-direction: column;
  height: 100%;
}

@media (max-width: 640px) {

  .alchemy-dialog {
    width: 100vw;
    height: 100dvh;
    border-radius: 0;
  }

}

</style>
