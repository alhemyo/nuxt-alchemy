<script setup lang="ts">

import { ref, watch, onMounted } from 'vue'
import { drafts } from './drafts'
import { getDraftKey } from './picks'
import { getImage, getHeading, describeBefore, describeChange } from './changes'
import { canRestore, loadChanges, loadHistory, describeMoment, restoreChanges } from './history'

import ConfirmRow from './ConfirmRow.vue'
import DraftValue from './DraftValue.vue'
import EditorFace from './EditorFace.vue'
import EditorIcon from './EditorIcon.vue'
import EditorButton from './EditorButton.vue'

import type { HistoryEntry, HistoryChange } from '../types'

// Everything that was ever published, with a way back

/** More than this at once is a developer's work, and slow to look through. */

const STEP = 20

const next       = ref<number | undefined>( 1 )
const limit      = ref( STEP )
const entries    = ref<HistoryEntry[]>([])
const message    = ref( '' )
const isLoading  = ref( false )
const isBusy     = ref( false )

/** The one version that is open, and what it changed. */

const opened     = ref( '' )
const changes    = ref<HistoryChange[]>()

/** Key of the change to ask about, or of all of them. */

const ALL        = '*'
const confirming = ref( '' )

async function loadMore() {

  if ( !next.value || isLoading.value )
    return

  isLoading.value = true
  message.value   = ''

  try {

    const result = await loadHistory( next.value )

    // Something published meanwhile moves the others down

    const known = new Set( entries.value.map( entry => entry.version ))

    entries.value.push( ...result.entries.filter( entry => !known.has( entry.version )))
    next.value = result.next

  }
  catch ( error ) {

    message.value = getMessage( error )

  }

  isLoading.value = false

}

async function toggle({ version }: HistoryEntry ) {

  confirming.value = ''
  message.value    = ''
  changes.value    = undefined
  limit.value      = STEP
  opened.value     = opened.value === version ? '' : version

  await refresh()

}

/** Loads what the open version changed. Another one may be open by the time it arrives. */

async function refresh() {

  const version = opened.value

  if ( !version )
    return

  try {

    const result = await loadChanges( version )

    if ( opened.value === version )
      changes.value = result

  }
  catch ( error ) {

    if ( opened.value !== version )
      return

    opened.value  = ''
    message.value = getMessage( error )

  }

}

function getMessage( error: unknown ) {

  return ( error as { data?: { message?: string } }).data?.message ?? 'The history didn\'t load. Try again in a moment.'

}

function getOpenChanges() {

  return ( changes.value ?? []).filter( canRestore )

}

async function restore( chosen: HistoryChange[], key: string ) {

  const isNewer = chosen.some( change => change.state === 'changed' )

  // Nobody should lose newer work to a wrong click

  if ( isNewer && confirming.value !== key ) {

    confirming.value = key
    return

  }

  confirming.value = ''
  isBusy.value     = true

  await restoreChanges( opened.value, chosen, isNewer )
  await refresh()

  isBusy.value = false

}

// A draft that comes or goes may change what can still be undone

watch( drafts, () => !isBusy.value && refresh())

onMounted( loadMore )

</script>

<template>

  <section class="alchemy-history" aria-label="History">

    <ul class="al-versions">

      <li v-for="entry in entries" :key="entry.version" class="al-version">

        <button type="button" class="al-entry" :aria-expanded="opened === entry.version" @click="toggle( entry )">

          <EditorFace :name="entry.name" :size="24" :picture="entry.picture" />

          <span class="al-about">

            <strong>{{ entry.isOwn ? 'You' : entry.name }}</strong>

            <small>{{ describeMoment( entry.publishedAt ) }}</small>

            <span class="al-summary">{{ entry.summary }}</span>

          </span>

        </button>

        <!-- What it changed -->

        <div v-if="opened === entry.version" class="al-details">

          <small v-if="!changes" role="status">Loading…</small>

          <small v-else-if="!changes.length">Nothing you can edit here</small>

          <ul v-else class="al-changes">

            <li v-for="change in changes.slice( 0, limit )" :key="getDraftKey( change )">

              <div class="al-change">

                <span class="al-words">

                  <small v-if="getHeading( change )">{{ getHeading( change ) }}</small>

                  <DraftValue
                    v-if="describeBefore( change )"
                    is-old
                    :text="describeBefore( change )!"
                    :image="getImage( change, change.base )"
                  />

                  <DraftValue :text="describeChange( change, change.value )" :image="getImage( change, change.value )" />

                </span>

                <EditorButton
                  v-if="canRestore( change ) && confirming !== getDraftKey( change )"
                  class="al-undo"
                  icon="undo"
                  label="Undo this change"
                  :disabled="isBusy"
                  @click="() => restore( [ change ], getDraftKey( change ))"
                />

                <span v-else-if="change.state === 'undone'" class="al-undone" role="img" aria-label="Undone" title="Undone">

                  <EditorIcon name="check" :size="16" />

                </span>

              </div>

              <ConfirmRow
                v-if="confirming === getDraftKey( change )"
                action="Undo"
                question="Changed since. Undo anyway?"
                @cancel="confirming = ''"
                @confirm="() => restore( [ change ], getDraftKey( change ))"
              />

            </li>

          </ul>

          <!-- All of it -->

          <EditorButton v-if="changes && changes.length > limit" @click="limit += STEP">Show more</EditorButton>

          <ConfirmRow
            v-if="confirming === ALL"
            action="Undo all"
            question="Some changed since. Undo?"
            @cancel="confirming = ''"
            @confirm="() => restore( getOpenChanges(), ALL )"
          />

          <EditorButton
            v-else-if="getOpenChanges().length > 1"
            icon="undo"
            is-outlined
            :disabled="isBusy"
            @click="() => restore( getOpenChanges(), ALL )"
          >Undo all</EditorButton>

        </div>

      </li>

    </ul>

    <p v-if="message" role="alert">{{ message }}</p>

    <small v-if="isLoading" role="status">Loading…</small>

    <small v-else-if="!entries.length && !next">Nothing published yet</small>

    <EditorButton v-else-if="next" @click="loadMore">{{ message ? 'Try again' : 'Show older' }}</EditorButton>

  </section>

</template>

<style scoped>

ul {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  min-width: 0;
  margin: 0;
  font-size: 13px;
  line-height: 18px;
}

.al-version + .al-version {
  border-top: 1px solid var(--al-line);
}

.al-entry {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  width: 100%;
  min-height: 0;
  margin: 0;
  padding: 12px 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  box-shadow: none;
  color: inherit;
  font: inherit;
  letter-spacing: normal;
  text-align: left;
  text-transform: none;
  cursor: pointer;
}

.al-entry:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 2px;
}

.al-about {
  display: grid;
  flex: 1;
  grid-template-columns: 1fr auto;
  align-items: baseline;
  gap: 2px 8px;
  min-width: 0;
}

strong {
  overflow: hidden;
  color: var(--al-ink);
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: 600;
  font-size: var(--al-text);
  line-height: 20px;
}

small {
  color: var(--al-help);
  font-size: 12px;
  line-height: 16px;
}

.al-summary {
  display: -webkit-box;
  overflow: hidden;
  grid-column: 1 / -1;
  color: var(--al-mute);
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.al-entry[aria-expanded='true'] .al-summary {
  -webkit-line-clamp: none;
}

/* In line with the name */

.al-details {
  display: grid;
  justify-items: start;
  gap: 12px;
  padding: 0 0 16px 32px;
}

.al-changes {
  gap: 12px;
  width: 100%;
}

.al-changes li {
  display: grid;
  gap: 6px;
}

.al-change {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.al-words {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

.al-undo {
  height: 28px;
}

.al-undo.al-is-icon,
.al-undone {
  width: 28px;
}

.al-undone {
  display: grid;
  flex: none;
  place-items: center;
  height: 28px;
  color: var(--al-help);
}

p {
  margin: 0;
  color: var(--al-red);
}

@media (max-width: 640px) {

  .al-undo {
    height: var(--al-tap);
  }

  .al-undo.al-is-icon,
  .al-undone {
    width: var(--al-tap);
  }

}

</style>
