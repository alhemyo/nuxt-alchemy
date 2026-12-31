<script setup lang="ts">

import { ref, useId, computed, useTemplateRef } from 'vue'
import { describeMoment } from './history'
import { previewLink, createPreviewLink, getPreviewAddress, withdrawPreviewLink } from './previews'

import EditorButton from './EditorButton.vue'

// A link for someone who can't sign in, such as whoever has to approve a text

const emit = defineEmits<{
  back: []
}>()

const COPIED = 2000

const id       = useId()
const input    = useTemplateRef<HTMLInputElement>( 'input' )
const isBusy   = ref( false )
const problem  = ref( '' )
const isCopied = ref( false )

const address = computed(() => previewLink.value ? getPreviewAddress( previewLink.value ) : '' )

async function run( work: () => Promise<void> ) {

  isBusy.value  = true
  problem.value = ''

  await work().catch(() => problem.value = 'That didn\'t work. Try again in a moment.' )

  isBusy.value = false

}

async function copy() {

  try {

    await navigator.clipboard.writeText( address.value )

    isCopied.value = true
    setTimeout(() => isCopied.value = false, COPIED )

  }
  catch {

    // Some browsers refuse. The link is then ready to be copied by hand.

    input.value?.select()

  }

}

</script>

<template>

  <div class="alchemy-preview">

    <header>

      <EditorButton icon="left" label="Back" @click="emit( 'back' )" />

      <h2>Preview link</h2>

    </header>

    <section class="alchemy-scroll" aria-label="Preview link">

      <p>Anyone with this link sees everyone's unpublished changes, but can't edit.</p>

      <EditorButton v-if="!previewLink" look="main" :disabled="isBusy" @click="run( createPreviewLink )">Create link</EditorButton>

      <template v-else>

        <div class="al-link">

          <label :for="id">Link to this page</label>

          <div class="al-row">

            <input
              :id="id"
              ref="input"
              readonly
              type="text"
              class="alchemy-field"
              :value="address"
              @focus="input?.select()"
            >

            <EditorButton is-outlined :icon="isCopied ? 'check' : 'copy'" :label="isCopied ? 'Copied' : 'Copy link'" @click="copy" />

          </div>

          <small>Works until {{ describeMoment( previewLink.expiresAt ) }}</small>

        </div>

        <EditorButton is-outlined look="danger" :disabled="isBusy" @click="run( withdrawPreviewLink )">Stop sharing</EditorButton>

      </template>

      <p v-if="problem" class="al-problem" role="alert">{{ problem }}</p>

    </section>

  </div>

</template>

<style scoped>

.alchemy-preview {
  display: flex;
  flex-direction: column;
}

header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 0 16px 4px 8px;
}

h2 {
  margin: 0;
  color: var(--al-ink);
  font: 600 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
}

p {
  margin: 0;
  font-size: 13px;
  line-height: 18px;
}

.al-link {
  display: grid;
  gap: 4px;
}

label {
  margin: 0;
  color: var(--al-ink);
  font: 500 12px/16px system-ui, sans-serif;
}

.al-row {
  display: flex;
  gap: 6px;
}

input {
  flex: 1;
  width: 0;
  min-width: 0;
  text-overflow: ellipsis;
}

small {
  color: var(--al-help);
  font-size: 12px;
  line-height: 16px;
}

.al-problem {
  color: var(--al-red);
}

</style>
