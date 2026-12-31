<script setup lang="ts">

import { ref, useId, useTemplateRef } from 'vue'

import EditorButton from './EditorButton.vue'

/** An address to copy, with a button that does it. */

defineProps<{
  label:   string
  address: string
}>()

const COPIED = 2000

const id       = useId()
const input    = useTemplateRef<HTMLInputElement>( 'input' )
const isCopied = ref( false )

async function copy( address: string ) {

  try {

    await navigator.clipboard.writeText( address )

    isCopied.value = true
    setTimeout(() => isCopied.value = false, COPIED )

  }
  catch {

    // Some browsers refuse. The address is then ready to be copied by hand.

    input.value?.select()

  }

}

</script>

<template>

  <div class="alchemy-address">

    <label :for="id">{{ label }}</label>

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

      <EditorButton is-outlined :icon="isCopied ? 'check' : 'copy'" :label="isCopied ? 'Copied' : 'Copy'" @click="copy( address )" />

    </div>

    <slot />

  </div>

</template>

<style scoped>

.alchemy-address {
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

</style>
