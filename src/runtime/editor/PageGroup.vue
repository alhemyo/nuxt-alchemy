<script setup lang="ts">

/** What was found on one page, in a list of the bar. */

defineProps<{
  title: string
  /** Says more about the page, such as its language. */
  note?: string
}>()

</script>

<template>

  <div class="alchemy-page-group">

    <h2>{{ title }}<small v-if="note">{{ note }}</small></h2>

    <slot />

  </div>

</template>

<style scoped>

.alchemy-page-group {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

h2 {
  margin: 0;
  padding: 0 8px 2px;
  color: inherit;
  font: 600 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
  overflow-wrap: anywhere;
}

small {
  margin-left: 6px;
  color: var(--al-help);
  font-size: 12px;
  font-weight: 400;
}

</style>
