<script setup lang="ts">

import { saveState } from './state'
import { describeMoment } from './history'
import { getDraftKey, groupByEditor, describeOwner } from './picks'
import { MAX_MESSAGE_LENGTH } from '../shared/messages'
import { useId, computed, onMounted, useTemplateRef } from 'vue'
import { issues, picked, choices, publishDrafts, publishMessage } from './drafts'

import {
  getImage,
  getFieldName,
  groupByPlace,
  describeLinks,
  describeOther,
  describeBefore,
  describeChange
} from './changes'

import DraftValue from './DraftValue.vue'
import EditorFace from './EditorFace.vue'
import EditorButton from './EditorButton.vue'
import GrowingInput from './GrowingInput.vue'
import PublishCheck from './PublishCheck.vue'

import type { Draft } from '../types'

// The last look before something goes on the site, and a few words about it for the history

const emit = defineEmits<{
  back:      []
  published: []
}>()

const id      = useId()
const element = useTemplateRef<HTMLElement>( 'element' )

const isBusy = computed(() => saveState.status === 'saving' )
const places = computed(() => groupByPlace( picked.value ).map( place => ({ ...place, sections: groupByEditor( place.drafts ) })))

/** Tells whether someone else's version stays, so nothing of the draft goes on the site. */

function isDropped( draft: Draft ) {

  return choices.value[getDraftKey( draft )] === 'theirs'

}

/** Reads what will be on the site, which can be someone else's version. */

function getResult( draft: Draft ) {

  const issue = isDropped( draft ) ? issues.value[getDraftKey( draft )] : undefined

  return issue
    ? { text: describeOther( draft, issue ), image: getImage( draft, issue.theirs ) }
    : { text: describeChange( draft, draft.value ), image: getImage( draft, draft.value ) }

}

async function publish() {

  if ( await publishDrafts())
    emit( 'published' )

}

// On a phone, the keyboard would cover the summary

onMounted(() => {

  const target = matchMedia( '(hover: hover)' ).matches ? 'textarea' : 'button'

  element.value?.querySelector<HTMLElement>( target )?.focus({ preventScroll: true })

})

</script>

<template>

  <div ref="element" class="alchemy-review">

    <header>

      <EditorButton icon="left" label="Back" :disabled="isBusy" @click="emit( 'back' )" />

      <h2>Summary</h2>

    </header>

    <!-- What goes on the site, by page -->

    <section class="alchemy-scroll" aria-label="Summary">

      <PublishCheck />

      <div v-for="place in places" :key="place.key" class="al-place">

        <h3>{{ place.name }}</h3>

        <div v-for="section in place.sections" :key="getDraftKey( section.drafts[0]! )" class="al-section">

          <ul>

            <li v-for="draft in section.drafts" :key="getDraftKey( draft )">

              <small v-if="getFieldName( draft )">{{ getFieldName( draft ) }}</small>

              <DraftValue
                v-if="describeBefore( draft ) && !isDropped( draft )"
                is-old
                is-whole
                :text="describeBefore( draft )!"
                :image="getImage( draft, draft.base )"
              />

              <DraftValue is-whole v-bind="getResult( draft )" />

              <small v-if="describeLinks( draft )">{{ describeLinks( draft ) }}</small>

            </li>

          </ul>

          <!-- Who made them, and when the last one was -->

          <div v-if="!section.drafts.every( isDropped )" class="al-who">

            <EditorFace :name="section.name" :size="16" :picture="section.picture" />

            <small class="al-name">{{ section.isOwn && !section.isAssistant ? 'You' : describeOwner( section ) }}</small>

            <small>{{ describeMoment( Math.max( ...section.drafts.map( draft => draft.updatedAt ))) }}</small>

          </div>

        </div>

      </div>

    </section>

    <!-- A few words about it -->

    <footer>

      <label :for="id">Describe your changes in one short sentence</label>

      <GrowingInput
        :id="id"
        v-model="publishMessage"
        required
        placeholder="What did you change?"
        :disabled="isBusy"
        :maxlength="MAX_MESSAGE_LENGTH"
      />

      <EditorButton look="main" :disabled="isBusy || !publishMessage.trim()" @click="publish">{{ isBusy ? saveState.message || 'Publish' : 'Publish' }}</EditorButton>

    </footer>

  </div>

</template>

<style scoped>

.alchemy-review {
  display: flex;
  flex-direction: column;
}

header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  padding: 0 16px 4px 8px;
}

h2,
h3 {
  margin: 0;
  color: var(--al-ink);
  font: 600 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
}

.al-place {
  display: grid;
  gap: 8px;
}

.al-place + .al-place {
  padding-top: 16px;
  border-top: 1px solid var(--al-line);
}

ul {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  display: grid;
  gap: 2px;
  min-width: 0;
  margin: 0;
  font-size: 13px;
  line-height: 18px;
}

small {
  color: var(--al-help);
  font-size: 12px;
  line-height: 16px;
}

.al-section {
  display: grid;
  gap: 8px;
  min-width: 0;
}

.al-section + .al-section {
  margin-top: 8px;
}

.al-who {
  display: flex;
  align-items: center;
  gap: 6px;
}

.al-name {
  overflow: hidden;
  min-width: 0;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.al-who small:last-child {
  flex: none;
  margin-left: auto;
}

footer {
  display: grid;
  flex: none;
  gap: 6px;
  padding: 12px 16px;
  border-top: 1px solid var(--al-line);
}

label {
  margin: 0;
  color: var(--al-ink);
  font: 500 12px/16px system-ui, sans-serif;
}

footer .al-main {
  width: 100%;
  height: 34px;
  margin-top: 6px;
}

@media (max-width: 640px) {

  footer .al-main {
    height: var(--al-tap);
  }

}

</style>
