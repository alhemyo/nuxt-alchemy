<script setup lang="ts">

import { findLocale } from './pages'
import { ref, watch, computed } from 'vue'
import { contentVersion } from './content'
import { describeLocale } from './values'
import { todo, loadTodo, siteLocales } from './todo'

import TaskList from './TaskList.vue'
import EditorIcon from './EditorIcon.vue'
import PanelSwitch from './PanelSwitch.vue'

const chosen   = ref( findLocale())
const problem  = ref( '' )
const isLoaded = ref( false )

const locales = computed(() => siteLocales.value.map( value => {

  const isOpen = todo.value.some( page => page.locale === value )

  return { value, isOpen, name: value.toUpperCase(), title: `${describeLocale( value )}${isOpen ? ', something left to do' : ''}` }

}))

const locale = computed(() => siteLocales.value.includes( chosen.value ?? '' ) ? chosen.value : siteLocales.value[0] )

/** What is left in this language. */

const pages = computed(() => todo.value.filter( page => !page.locale || page.locale === locale.value ))

async function load() {

  try {

    await loadTodo()

    problem.value = ''

  }
  catch {

    problem.value = 'Couldn\'t load the list. Close it and try again.'

  }

  isLoaded.value = true

}

watch( contentVersion, load )

load()

</script>

<template>

  <section class="alchemy-todo" aria-label="To do">

    <PanelSwitch
      v-if="locales.length > 1"
      label="Language"
      :items="locales"
      :value="locale ?? ''"
      @choose="value => chosen = value"
    />

    <div class="al-list">

      <p v-if="problem" class="al-problem" role="alert">{{ problem }}</p>

      <p v-else-if="isLoaded && !pages.length" class="al-empty">

        <EditorIcon name="check" />

        Nothing left to do

      </p>

      <TaskList :pages="pages" />

    </div>

  </section>

</template>

<style scoped>

.alchemy-todo {
  display: flex;
  flex-direction: column;
}

.al-list {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
  padding: 8px 8px 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

p {
  margin: 0;
  padding: 0 8px;
}

.al-problem {
  color: var(--al-red);
}

.al-empty {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--al-mute);
}

.al-empty .alchemy-icon {
  color: var(--al-accent);
}

</style>
