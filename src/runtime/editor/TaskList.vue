<script setup lang="ts">

import { computed } from 'vue'
import { groupTasks } from './task-rows'

import TaskRow from './TaskRow.vue'
import PageGroup from './PageGroup.vue'

import type { TodoPage } from '../types'

/** What is left to do, by page. */

const props = defineProps<{
  pages: TodoPage[]
}>()

const groups = computed(() => groupTasks( props.pages ))

</script>

<template>

  <PageGroup v-for="{ key, rows, title } in groups" :key="key" :title="title">

    <TaskRow v-for="( row, index ) in rows" :key="index" :row="row" panel="todo" />

  </PageGroup>

</template>
