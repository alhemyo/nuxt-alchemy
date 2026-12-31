<script setup lang="ts">

import { drafts, undoDraft } from './drafts'
import { ref, watch, computed, onBeforeUnmount } from 'vue'
import { currentPage, isPageDraft } from './pages'
import { saveState, reportSave, statusAction } from './state'

import EditorButton from './EditorButton.vue'

/** How long good news stays. A problem stays until it is solved. */

const SHORT = 4000
const LONG  = 9000

const isBusy = ref( false )

// A deleted page looks like any other until this is published

const deletion = computed(() => currentPage.value?.isDeleted ? drafts.value.find( draft => isPageDraft( draft, currentPage.value! )) : undefined )

const message = computed(() => saveState.message || ( deletion.value ? 'Removed. Visitors see this until you publish.' : '' ))
const action  = computed(() => saveState.message ? statusAction.value : deletion.value && { run: () => undoDraft( deletion.value! ), label: 'Undo' })

async function run() {

  isBusy.value = true

  await action.value?.run()

  isBusy.value = false

}

let timer: ReturnType<typeof setTimeout> | undefined

watch(() => [ saveState.status, saveState.message ], ([ status, text ]) => {

  clearTimeout( timer )

  if ( status === 'saved' && text )
    timer = setTimeout(() => reportSave( 'idle' ), statusAction.value ? LONG : SHORT )

})

onBeforeUnmount(() => clearTimeout( timer ))

</script>

<template>

  <div class="alchemy-ui alchemy-status" :class="{ 'al-is-shown': message, 'al-is-error': saveState.status === 'error' }">

    <p :role="saveState.status === 'error' ? 'alert' : 'status'">

      {{ message }}

      <span v-if="!message && saveState.status === 'saved'" class="alchemy-hidden">Saved</span>

    </p>

    <EditorButton
      v-if="action"
      look="accent"
      :disabled="isBusy"
      @click="run"
    >
      {{ action.label }}
    </EditorButton>

  </div>

</template>

<style scoped>

.alchemy-status {
  position: fixed;
  bottom: 20px;
  left: 50%;
  z-index: 2147482998;
  display: flex;
  align-items: center;
  gap: 6px;
  width: max-content;
  max-width: calc(100vw - 32px);
  transform: translateX(-50%);
}

.al-is-shown {
  min-height: 44px;
  padding: 5px 6px 5px 16px;
  border: 1px solid var(--al-pop);
  border-radius: 12px;
  background: var(--al-paper);
  box-shadow: 0 6px 20px rgb(28 26 39 / 12%);
}

.al-is-shown p:last-child {
  padding-right: 10px;
}

p {
  margin: 0;
  color: inherit;
  font: inherit;
}

.al-is-error p {
  color: var(--al-red);
}

/* In the middle of what an open form leaves of the page */

@media (min-width: 641px) {

  .al-is-above-bar {
    left: calc(50% - 214px);
    max-width: calc(100vw - 460px);
  }

}

/* Above the tools that are at the bottom there */

@media (max-width: 640px) {

  .alchemy-status {
    bottom: 76px;
  }

  .al-is-beside-bar {
    left: calc(50% - 24px);
    max-width: calc(100vw - 112px);
  }

  /* A form leaves no space beside it */

  .al-is-above-bar {
    z-index: 2147483001;
  }

}

</style>
