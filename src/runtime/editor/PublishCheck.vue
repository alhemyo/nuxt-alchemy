<script setup lang="ts">

import { ref, computed } from 'vue'
import { groupTasks } from './task-rows'
import { addLanguage } from './changes'
import { problems, hasCheckFailed } from './check'

import TaskRow from './TaskRow.vue'

// What may need another look before it goes on the site. It never stops anyone.

/** More than this would push the summary out of sight. */

const MOST_ROWS = 4

const showAll = ref( false )

const rows = computed(() => groupTasks( problems.value ).flatMap( group => group.rows.map( row => ({
  row,
  place: addLanguage( group.title, row.page.collection )
}))))

const shown = computed(() => showAll.value || rows.value.length <= MOST_ROWS ? rows.value : rows.value.slice( 0, MOST_ROWS - 1 ))

</script>

<template>

  <div v-if="rows.length" class="alchemy-publish-check">

    <p>Worth a look before you publish</p>

    <div class="al-rows">

      <TaskRow v-for="( { row, place }, index ) in shown" :key="index" :row="row" :place="place" panel="publish" />

    </div>

    <button v-if="shown.length < rows.length" type="button" @click="showAll = true">Show {{ rows.length - shown.length }} more</button>

  </div>

  <p v-else-if="hasCheckFailed" class="alchemy-publish-check">Couldn't check these changes for problems</p>

</template>

<style scoped>

.alchemy-publish-check {
  display: grid;
  gap: 4px;
  margin: 0;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--al-line);
}

p {
  margin: 0;
  color: var(--al-help);
  font: 400 12px/16px system-ui, sans-serif;
  letter-spacing: normal;
}

/* The rows have room around them for when they are pointed at. Their words line up with the rest. */

.al-rows {
  display: grid;
  min-width: 0;
  margin: 0 -8px;
}

button {
  justify-self: start;
  margin: 0;
  padding: 4px 0;
  border: 0;
  background: none;
  box-shadow: none;
  color: var(--al-accent);
  font: 500 12px/16px system-ui, sans-serif;
  letter-spacing: normal;
  text-transform: none;
  cursor: pointer;
}

button:hover {
  text-decoration: underline;
}

button:focus-visible {
  border-radius: 4px;
  outline: 2px solid #6d5ae6;
  outline-offset: 2px;
}

@media (max-width: 640px) {

  button {
    min-height: var(--al-tap);
  }

}

</style>
