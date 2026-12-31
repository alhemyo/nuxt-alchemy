<script setup lang="ts">

import EditorButton from './EditorButton.vue'

defineProps<{
  count:       number
  index:       number
  title:       string
  isBusy:      boolean
  canRemove:   boolean
  /** Whether the items are below each other, not beside. */
  isVertical?: boolean
}>()

const emit = defineEmits<{
  move:   [ to: number ]
  remove: []
}>()

defineSlots<{
  default?: () => unknown
}>()

</script>

<template>

  <div class="alchemy-item-tools" role="group" :aria-label="title">

    <EditorButton
      :icon="isVertical ? 'up' : 'left'"
      label="Move back"
      :disabled="isBusy || index === 0"
      @click="emit( 'move', index - 1 )"
    />

    <EditorButton
      :icon="isVertical ? 'down' : 'right'"
      label="Move forward"
      :disabled="isBusy || index === count - 1"
      @click="emit( 'move', index + 1 )"
    />

    <slot />

    <EditorButton
      icon="bin"
      look="danger"
      class="al-bin"
      :label="canRemove ? 'Remove' : 'This can’t be removed. The list would be too short.'"
      :disabled="isBusy || !canRemove"
      @click="emit( 'remove' )"
    />

  </div>

</template>

<style scoped>

.alchemy-item-tools {
  display: flex;
  align-items: center;
}

.al-bin {
  margin-left: auto;
}

</style>
