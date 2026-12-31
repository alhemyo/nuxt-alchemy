<script setup lang="ts">

import { drafts, undoDraft, removePage } from './drafts'
import { ref, computed } from 'vue'
import { saveState } from './state'
import { getLabel, getLanguage } from './values'
import { details, groupFields, getSuggestion, nearbyCollection } from './details'

import {
  addPage,
  isFinal,
  copyPage,
  openPage,
  showOnSite,
  currentPage,
  isPageDraft
} from './pages'

import PageForm from './PageForm.vue'
import PageLink from './PageLink.vue'
import ConfirmRow from './ConfirmRow.vue'
import EditorButton from './EditorButton.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import DocumentFields from './DocumentFields.vue'

import type { PageDetails } from '../types'

const isAdding     = ref( false )
const isConfirming = ref( false )

const isBusy = computed(() => saveState.status === 'saving' )

const groups = computed(() => details.value
  .map( item => ({ ...item, ...groupFields( item ), key: `${item.document.$alchemy!.collection}/${item.document.$alchemy!.id}` }))
  .filter( item => item.visibility || item.seo.length || item.others.length )
)

/** Several documents need a name to tell them apart. */

function getHeading({ name, document }: PageDetails ) {

  const title    = document.title ? String( document.title ) : getLabel( name )
  const language = getLanguage( document.$alchemy!.collection )

  return language ? `${title} (${language})` : title

}

// ---- [ SHOW ON THE SITE ]

const shown = computed(() => details.value.find( item => item.visibility ))

async function toggleShown( isShown: boolean ) {

  const { id, collection, isPublished } = shown.value!.visibility!

  // The status says why, when this fails

  await showOnSite({ id, collection }, isShown, isPublished ).catch(() => undefined )

}

// ---- [ THE PAGE AS A WHOLE ]

async function add() {

  const collection = nearbyCollection.value!
  const page       = await addPage( collection ).catch(() => undefined )

  // Something needs a decision first

  if ( page )
    await openPage( page )
  else if ( saveState.status !== 'error' )
    isAdding.value = true

}

async function remove() {

  const page = currentPage.value!

  // What is a draft can be undone, so there is nothing to confirm

  if ( isFinal( page ) && !isConfirming.value ) {

    isConfirming.value = true
    return

  }

  isConfirming.value = false

  // The status says why, when this fails

  await removePage( page ).catch(() => undefined )

}

async function restore() {

  const draft = drafts.value.find( item => isPageDraft( item, currentPage.value! ))

  if ( draft )
    await undoDraft( draft )

}

</script>

<template>

  <section aria-label="This page">

    <!-- Something new, which can't be filled in on the page -->

    <PageForm
      v-if="isAdding && nearbyCollection"
      :collection="nearbyCollection"
      @cancel="isAdding = false"
    />

    <div v-else-if="currentPage?.isDeleted" class="alchemy-group">

      <p>This is removed. Visitors see it until you publish.</p>

      <EditorButton icon="undo" class="al-action" is-outlined :disabled="isBusy" @click="restore">Bring it back</EditorButton>

    </div>

    <template v-else>

      <!-- Where it is, and who sees it -->

      <div v-if="shown || currentPage" class="alchemy-group">

        <div v-if="shown" class="al-switch">

          <span>Show on the site</span>

          <ToggleSwitch label="Show on the site" :model-value="shown.visibility!.isPublished !== false" @update:model-value="toggleShown" />

        </div>

        <PageLink v-if="currentPage" :key="`${currentPage.slug} ${currentPage.newSlug}`" :page="currentPage" :can-change="currentPage.slug !== 'index'" />

      </div>

      <hr v-if="( shown || currentPage ) && groups.some( item => item.seo.length || item.others.length )" class="alchemy-line">

      <!-- Search engines and shared links -->

      <template v-for="group in groups" :key="group.key">

        <div v-if="group.seo.length" class="alchemy-group">

          <h2>SEO</h2>

          <DocumentFields :fields="group.seo" :document="group.document" :suggest="field => getSuggestion( group.document, field )" />

        </div>

      </template>

      <!-- Everything that isn't on the page itself -->

      <template v-for="group in groups" :key="group.key">

        <div v-if="group.others.length" class="alchemy-group">

          <h2>{{ groups.length > 1 ? getHeading( group ) : 'More' }}</h2>

          <DocumentFields :fields="group.others" :document="group.document" />

        </div>

      </template>

      <!-- The page as a whole -->

      <template v-if="currentPage || nearbyCollection">

        <hr v-if="currentPage || groups.length" class="alchemy-line">

        <ConfirmRow
          v-if="isConfirming"
          question="Delete for good?"
          @cancel="isConfirming = false"
          @confirm="remove"
        />

        <div v-else class="al-actions">

          <EditorButton
            v-if="nearbyCollection"
            icon="plus"
            class="al-action"
            is-outlined
            :disabled="isBusy"
            @click="add"
          >
            Add to {{ getLabel( nearbyCollection.group ) }}
          </EditorButton>

          <template v-if="currentPage">

            <EditorButton icon="copy" class="al-action" is-outlined :disabled="isBusy" @click="copyPage( currentPage ).catch(() => undefined )">Make a copy</EditorButton>

            <EditorButton
              icon="bin"
              look="danger"
              class="al-action"
              is-outlined
              :disabled="isBusy"
              @click="remove"
            >
              Delete
            </EditorButton>

          </template>

        </div>

      </template>

    </template>

  </section>

</template>

<style scoped>

p {
  margin: 0;
}

.al-switch {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.al-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.al-action {
  align-self: flex-start;
}

</style>
