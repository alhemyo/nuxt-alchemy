<script setup lang="ts">

import { ref } from 'vue'

// Tells people with a preview link that the site isn't like this yet. They have no editor, so it brings its own look.

const props = defineProps<{
  home: string
}>()

const isBusy = ref( false )

async function leave() {

  isBusy.value = true

  try {

    await $fetch( '/api/_alchemy/preview', { method: 'DELETE' })

    // The page itself may be new, and not there for everyone else

    window.location.assign( props.home )

  }
  catch {

    isBusy.value = false

  }

}

</script>

<template>

  <div class="alchemy-preview-note" role="status">

    Preview, not published yet

    <button type="button" :disabled="isBusy" @click="leave">Leave</button>

  </div>

</template>

<style scoped>

.alchemy-preview-note {
  position: fixed;
  z-index: 2147482997;
  bottom: 12px;
  left: 12px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px 3px 3px 12px;
  border: 1px solid rgb(255 255 255 / 14%);
  border-radius: 9px;
  background: #1f1d2a;
  box-shadow: 0 4px 14px rgb(28 26 39 / 20%);
  color: #f1eff8;
  color-scheme: dark;
  font: 400 13px/18px system-ui, sans-serif;
  letter-spacing: normal;
  text-transform: none;
  white-space: nowrap;
}

button {
  min-width: 0;
  height: 28px;
  min-height: 0;
  margin: 0;
  padding: 0 9px;
  border: 0;
  border-radius: 7px;
  background: none;
  box-shadow: none;
  color: #b3a7ff;
  font: 600 13px/18px system-ui, sans-serif;
  letter-spacing: normal;
  text-transform: none;
  cursor: pointer;
}

button:hover {
  background: #312e40;
}

button:focus-visible {
  outline: 2px solid #b3a7ff;
}

@media (max-width: 640px) {

  button {
    height: 44px;
    padding: 0 14px;
  }

}

@media print {

  .alchemy-preview-note {
    display: none;
  }

}

</style>
