<script setup lang="ts">

import { ref, computed } from 'vue'
import { getOpen, siteCheck, needsSetup, loadSiteCheck } from './site-check'

import EditorIcon from './EditorIcon.vue'
import EditorButton from './EditorButton.vue'

// For the developer, while the site runs on their computer. Editors never see it.

const COPIED  = 2000
const COMMAND = 'npx nuxt-alchemy setup'

const problem  = ref( '' )
const isCopied = ref( false )
const isLoaded = ref( false )

const groups = computed(() => siteCheck.value.map( group => ({ title: group.title, open: getOpen( group ) })))

/** Every second part was between backticks. */

function split( text: string ) {

  return text.split( '`' ).map(( part, index ) => ({ part, isCode: index % 2 === 1 }))

}

async function load() {

  try {

    await loadSiteCheck( true )

  }
  catch {

    problem.value = 'The check didn\'t work. Try `npx nuxt-alchemy check` in the terminal.'

  }

  isLoaded.value = true

}

async function copy() {

  // Some browsers refuse. The command can then be selected by hand.

  await navigator.clipboard.writeText( COMMAND ).then(() => isCopied.value = true, () => {})

  setTimeout(() => isCopied.value = false, COPIED )

}

load()

</script>

<template>

  <section class="alchemy-check alchemy-scroll" aria-label="Site check" :aria-busy="!isLoaded">

    <p v-if="problem" class="al-problem" role="alert">{{ problem.replaceAll( '`', '' ) }}</p>

    <!-- What was known before stays, until the new answer is there -->

    <div v-for="{ open, title } in groups" :key="title" class="al-group">

      <h2>

        {{ title }}

        <EditorIcon v-if="!open.length" name="check" />

      </h2>

      <p v-for="{ mark, text, canWait } in open" :key="text" :class="{ 'al-wrong': mark === '✗' && !canWait }">
        <component :is="isCode ? 'code' : 'span'" v-for="( { part, isCode }, index ) in split( text )" :key="index">{{ part }}</component>
      </p>

    </div>

    <p v-if="!isLoaded" class="al-busy" role="status">Checking…</p>

    <!-- One command takes care of most of it -->

    <div v-if="needsSetup" class="al-command">

      <code>{{ COMMAND }}</code>

      <EditorButton is-outlined :icon="isCopied ? 'check' : 'copy'" :label="isCopied ? 'Copied' : 'Copy command'" @click="copy" />

    </div>

  </section>

</template>

<style scoped>

.al-group {
  display: grid;
  gap: 4px;
  min-width: 0;
}

h2 {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: var(--al-ink);
  font: 600 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
}

h2 .alchemy-icon {
  color: var(--al-accent);
}

p {
  margin: 0;
  color: var(--al-mute);
  font-size: 13px;
  line-height: 18px;
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.al-wrong,
.al-problem {
  color: var(--al-red);
}

code {
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  color: var(--al-ink);
  font: 12px/18px ui-monospace, monospace;
}

.al-command {
  display: flex;
  align-items: center;
  gap: 6px;
}

.al-command code {
  flex: 1;
  padding: 6px 10px;
  border: 1px solid var(--al-field);
  border-radius: 8px;
}

</style>
