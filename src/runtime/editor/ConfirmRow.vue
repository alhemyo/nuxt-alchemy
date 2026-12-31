<script setup lang="ts">

import EditorButton from './EditorButton.vue'

/** Asks once more, before something that can't be undone. */

withDefaults( defineProps<{
  /** What the button that goes ahead says. */
  action?:  string
  question: string
}>(), { action: 'Delete' })

const emit = defineEmits<{
  cancel:  []
  confirm: []
}>()

</script>

<template>

  <div class="alchemy-confirm" role="alert">

    <span>{{ question }}</span>

    <EditorButton @click="emit( 'cancel' )">Keep</EditorButton>

    <EditorButton look="danger" @click="emit( 'confirm' )">{{ action }}</EditorButton>

  </div>

</template>

<style scoped>

.alchemy-confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  color: var(--al-ink);
}

span {
  flex: 1 1 auto;
}

.alchemy-button {
  padding: 0 8px;
}

</style>
