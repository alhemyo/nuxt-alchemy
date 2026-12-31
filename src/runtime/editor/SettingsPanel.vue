<script setup lang="ts">

import { settle, settings, hasUnsaved } from './state'
import { computed } from 'vue'
import { settingsScope } from './panels'
import { hasAssistants } from './assistants'
import { hasPageSettings } from './details'

import PanelSwitch from './PanelSwitch.vue'
import PageSettings from './PageSettings.vue'
import SiteSettings from './SiteSettings.vue'
import AssistantSettings from './AssistantSettings.vue'

import type { SettingsScope } from './panels'

/** Only those that have something to show. */

const scopes = computed(() => [
  { value: 'page' as const, name: 'This page', isShown: hasPageSettings.value },
  { value: 'site' as const, name: 'Whole site', isShown: settings.value.length > 0 },
  { value: 'assistants' as const, name: 'Assistants', isShown: hasAssistants.value }
].filter( item => item.isShown ))

const scope = computed(() => ( scopes.value.find( item => item.value === settingsScope.value ) ?? scopes.value[0] )?.value )

async function choose( scope: SettingsScope ) {

  await settle()

  if ( !hasUnsaved())
    settingsScope.value = scope

}

</script>

<template>

  <div class="alchemy-settings">

    <PanelSwitch v-if="scope && scopes.length > 1" label="Settings for" :items="scopes" :value="scope" @choose="choose" />

    <PageSettings v-if="scope === 'page'" class="alchemy-scroll" />

    <AssistantSettings v-else-if="scope === 'assistants'" class="alchemy-scroll" />

    <SiteSettings v-else class="alchemy-scroll" />

  </div>

</template>

<style>

/* Not scoped, as every form of the bar scrolls like this */

.alchemy-scroll {
  display: flex;
  flex: 1 1 0;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
  margin: 0;
  padding: 8px 16px 16px;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.alchemy-scroll > * {
  flex: none;
}

.alchemy-group {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}

.alchemy-group > h2 {
  margin: 0;
  color: inherit;
  font: 500 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
  overflow-wrap: anywhere;
}

.alchemy-line {
  height: 1px;
  margin: 0;
  border: 0;
  background: var(--al-line);
}

</style>

<style scoped>

.alchemy-settings {
  display: flex;
  flex-direction: column;
}

</style>
