<script setup lang="ts">

import { openTask } from './todo'
import { getAddress } from './images'

import PageRow from './PageRow.vue'

import type { Panel } from './panels'
import type { TaskRow } from './task-rows'

/** One thing that is left to do. A click opens its place. */

defineProps<{
  row:    TaskRow
  /** The panel that opens again afterwards. */
  panel:  Panel
  /** The page it is on, where no heading says so. */
  place?: string
}>()

</script>

<template>

  <PageRow @click="openTask( row.page, row.task, panel )">

    <img v-if="row.task.image" :src="getAddress( row.task.image )" alt="">

    <span class="words">

      <span class="title">{{ row.title }}</span>

      <span v-if="place || row.quote" :class="[ 'quote', { 'is-whole': place } ]">{{ [ place, row.quote ].filter( Boolean ).join( ': ' ) }}</span>

    </span>

  </PageRow>

</template>

<style scoped>

img {
  flex: none;
  width: 44px;
  max-width: none;
  height: 34px;
  margin: 0;
  border-radius: 4px;
  object-fit: cover;
}

.words {
  display: grid;
  flex: 1;
  min-width: 0;
}

.title,
.quote {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.quote {
  color: var(--al-help);
  font-size: 12px;
  line-height: 16px;
}

.is-whole {
  white-space: normal;
  overflow-wrap: anywhere;
}

</style>
