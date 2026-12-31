<script setup lang="ts">

import { ref, computed } from 'vue'
import { describeMoment } from './history'
import { previewLink, createPreviewLink, getPreviewAddress, withdrawPreviewLink } from './previews'

import AddressField from './AddressField.vue'
import EditorButton from './EditorButton.vue'

// A link for someone who can't sign in, such as whoever has to approve a text

const emit = defineEmits<{
  back: []
}>()

const isBusy  = ref( false )
const problem = ref( '' )

const address = computed(() => previewLink.value ? getPreviewAddress( previewLink.value ) : '' )

async function run( work: () => Promise<void> ) {

  isBusy.value  = true
  problem.value = ''

  await work().catch(() => problem.value = 'That didn\'t work. Try again in a moment.' )

  isBusy.value = false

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

        <AddressField label="Link to this page" :address="address">

          <small>Works until {{ describeMoment( previewLink.expiresAt ) }}</small>

        </AddressField>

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

small {
  color: var(--al-help);
  font-size: 12px;
  line-height: 16px;
}

.al-problem {
  color: var(--al-red);
}

</style>
