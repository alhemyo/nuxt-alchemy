<script setup lang="ts">

import { findLocale } from './pages'
import { ref, watch, computed } from 'vue'
import { settingsLocale } from './panels'
import { contentVersion } from './content'
import { getLabel, describeLocale } from './values'
import { groupSettings, hasUntranslated } from './site-settings'
import { settle, settings, hasUnsaved, definitions } from './state'

import PanelSwitch from './PanelSwitch.vue'
import DocumentFields from './DocumentFields.vue'

import type { SettingsGroup } from './site-settings'
import type { EditableDocument } from '../types'

const groups  = ref<SettingsGroup[]>([])
const chosen  = ref( settingsLocale.value ?? findLocale())
const problem = ref( '' )

const shared     = computed(() => groups.value.filter( group => !group.documents[0]?.locale ))
const translated = computed(() => groups.value.filter( group => group.documents[0]?.locale ))

/** The languages, with a dot on those that still show the main one somewhere. */

const locales = computed(() => {

  const documents = translated.value.flatMap( group => group.documents )

  return [ ...new Set( documents.map( item => item.locale! )) ].map( value => {

    const isOpen = documents.some( item => item.locale === value && hasUntranslated( item.document ))
    const title  = `${describeLocale( value )}${isOpen ? ', not fully translated' : ''}`

    return { value, title, isOpen, name: value.toUpperCase() }

  })

})

const locale = computed(() => ( locales.value.find( item => item.value === chosen.value ) ?? locales.value[0] )?.value ?? '' )

/** Each group once: what is the same everywhere, then the chosen language of the others. */

const parts = computed(() => [
  { isTranslated: false, items: shared.value.map( group => ({ name: group.name, ...group.documents[0]! })) },
  { isTranslated: true, items: translated.value.flatMap( group => group.documents
    .filter( item => item.locale === locale.value )
    .map( item => ({ name: group.name, ...item }))) }
].filter( part => part.items.length ))

async function loadSettings() {

  try {

    groups.value = groupSettings( await Promise.all( settings.value.map( collection =>
      $fetch<EditableDocument<Record<string, unknown>>>( '/api/_alchemy/document', { query: { collection } })
    )))

    problem.value = ''

  }
  catch {

    problem.value = 'Couldn\'t load the settings. Close them and try again.'

  }

}

async function chooseLocale( value: string ) {

  await settle()

  if ( !hasUnsaved())
    chosen.value = value

}

watch( findLocale, value => { chosen.value = value })
watch( contentVersion, loadSettings )

loadSettings()

</script>

<template>

  <section aria-label="Whole site">

    <p v-if="problem" role="alert">{{ problem }}</p>

    <template v-for="( part, index ) in parts" :key="String( part.isTranslated )">

      <hr v-if="index" class="alchemy-line">

      <PanelSwitch
        v-if="part.isTranslated && locales.length > 1"
        class="alchemy-languages"
        label="Language"
        :items="locales"
        :value="locale"
        @choose="chooseLocale"
      />

      <!-- Another language is another document, so nothing of the last one stays in its inputs -->

      <div v-for="item in part.items" :key="item.collection" class="alchemy-group">

        <h2 v-if="groups.length > 1">{{ getLabel( item.name ) }}</h2>

        <DocumentFields :fields="definitions[item.collection] ?? []" :document="item.document" />

      </div>

    </template>

  </section>

</template>

<style scoped>

p {
  margin: 0;
  color: var(--al-red);
}

/* The panel already leaves room around it */

section > .alchemy-languages {
  margin: 0;
}

</style>
