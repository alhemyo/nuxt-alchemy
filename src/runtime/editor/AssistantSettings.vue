<script setup lang="ts">

import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { assistants, describeUse, endConnection, loadAssistants } from './assistants'

import ConfirmRow from './ConfirmRow.vue'
import AddressField from './AddressField.vue'
import EditorButton from './EditorButton.vue'

// The assistants that an editor connected, and how to connect one

const problem  = ref( '' )
const ending   = ref<string>()
const isAdding = ref( false )

const connections = computed(() => assistants.value?.connections ?? [] )
const showGuide   = computed(() => isAdding.value || !connections.value.length )

async function run( work: () => Promise<void> ) {

  problem.value = ''

  await work().catch(() => problem.value = 'That didn\'t work. Try again in a moment.' )

}

async function end( id: string ) {

  ending.value = undefined

  await run(() => endConnection( id ))

}

/** Connecting happens in another tab, so the list can be out of date after coming back. */

function handleReturn() {

  if ( !document.hidden )
    loadAssistants().catch(() => undefined )

}

onMounted(() => {
  run( loadAssistants )
  document.addEventListener( 'visibilitychange', handleReturn )
})

onBeforeUnmount(() => document.removeEventListener( 'visibilitychange', handleReturn ))

</script>

<template>

  <section aria-label="Assistants">

    <template v-if="assistants">

      <div v-if="connections.length" class="alchemy-group">

        <template v-for="item in connections" :key="item.id">

          <!-- The name stays where it is, so on a phone there is still room for both buttons -->

          <ConfirmRow
            v-if="ending === item.id"
            action="Disconnect"
            :question="item.name"
            @cancel="ending = undefined"
            @confirm="end( item.id )"
          />

          <div v-else class="al-connection">

            <div>

              <span>{{ item.name }}</span>

              <small>{{ item.host }}. {{ describeUse( item.usedAt ) }}.{{ item.canChange ? '' : ' Only reads.' }}</small>

            </div>

            <EditorButton is-outlined @click="ending = item.id">Disconnect</EditorButton>

          </div>

        </template>

      </div>

      <EditorButton v-if="!showGuide" is-outlined class="al-add" icon="plus" @click="isAdding = true">Connect another</EditorButton>

      <template v-else>

        <hr v-if="connections.length" class="alchemy-line">

        <p>Let the assistant you already use, such as Claude or ChatGPT, read this site and change its texts. Its changes are drafts, and wait under Publish for you.</p>

        <AddressField label="Address for assistants" :address="assistants.address" />

        <ol>
          <li>Open the connectors in your assistant's settings.</li>
          <li>Add a custom connector, and paste the address.</li>
          <li>Sign in here when it asks you to.</li>
        </ol>

      </template>

    </template>

    <p v-if="problem" class="al-problem" role="alert">{{ problem }}</p>

  </section>

</template>

<style scoped>

p {
  margin: 0;
  font-size: 13px;
  line-height: 18px;
}

.al-connection {
  display: flex;
  align-items: center;
  gap: 8px;
}

.al-connection > div {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

small {
  display: block;
  color: var(--al-help);
  font-size: 12px;
  line-height: 16px;
}

.al-add {
  align-self: flex-start;
}

ol {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0 0 0 18px;
  font-size: 13px;
  line-height: 18px;
  list-style: decimal;
}

.al-problem {
  color: var(--al-red);
}

</style>
