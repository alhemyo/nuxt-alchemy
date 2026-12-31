<script setup lang="ts">

import { checkPicked } from './check'
import { ref, watch, computed, onMounted } from 'vue'
import { getDraftKey, groupByEditor, describeOwner } from './picks'
import { leavePage, isCurrentPage } from './pages'
import { previewLink, loadPreviewLink } from './previews'
import { editor, settle, saveState, canPublish, hasUnsaved } from './state'

import {
  getImage,
  getHeading,
  describeLinks,
  describeOther,
  getPageChange,
  describeBefore,
  describeChange
} from './changes'

import {
  drafts,
  issues,
  picked,
  choices,
  undoAll,
  setPicked,
  sendDrafts,
  undoDraft,
  loadDrafts,
  isConflict
} from './drafts'

import TickBox from './TickBox.vue'
import ConfirmRow from './ConfirmRow.vue'
import DraftValue from './DraftValue.vue'
import EditorFace from './EditorFace.vue'
import EditorIcon from './EditorIcon.vue'
import PanelSwitch from './PanelSwitch.vue'
import HistoryList from './HistoryList.vue'
import PreviewPanel from './PreviewPanel.vue'
import EditorButton from './EditorButton.vue'
import PublishReview from './PublishReview.vue'

import type { Draft } from '../types'
import type { DraftSection } from './picks'

type Side = 'changes' | 'history'

const emit = defineEmits<{
  done: []
}>()

const SIDES: { value: Side, name: string }[] = [
  { value: 'changes', name: 'Changes' },
  { value: 'history', name: 'History' }
]

const side       = ref<Side>( drafts.value.length || !canPublish.value ? 'changes' : 'history' )
const undoing    = ref<Draft>()
const confirming = ref( '' )

/** The section that is about to be taken back. */

const clearing   = ref( '' )

/** Whether the editor is done choosing, and looks at everything once more. */

const isReviewing = ref( false )

/** Whether the preview link is open instead of the list. */

const isSharing = ref( false )

/** Whether the picked drafts are being looked at. */

const isChecking = ref( false )

const isBusy = computed(() => isChecking.value || saveState.status === 'saving' )

const sections = computed(() => groupByEditor( drafts.value ))

/** A single change says enough on its own, as long as it is the editor's. */

const hasHeadings = computed(() => drafts.value.length > 1 || sections.value.some( section => !section.isOwn || section.isAssistant ))

const publishLabel = computed(() => {

  const all   = drafts.value.length
  const count = picked.value.length

  return count && count < all ? `Publish ${count} of ${all}` : 'Publish'

})

/** Publishing again only helps once every picked draft with a problem is settled, or left out. */

const isBlocked = computed(() => !picked.value.length || picked.value.some( draft => {
  const key = getDraftKey( draft )
  return issues.value[key] && !choices.value[key]
}))

const getSectionKey = ({ name, isOwn, picture, isAssistant }: DraftSection ) => `${isAssistant} ${isOwn ? '' : `${name} ${picture}`}`

function describeCount({ drafts: { length } }: DraftSection ) {

  return length === 1 ? 'Undo this change?' : `Undo all ${length} changes?`

}

async function clear( section: DraftSection ) {

  clearing.value = ''

  await undoAll( section.drafts )

}

/** Says who made a draft, for a question about it. */

function describeAuthor({ isOwn, editorName, assistantName }: Draft ) {

  return describeOwner({ name: editorName, isOwn: Boolean( isOwn ), isAssistant: Boolean( assistantName ) })

}

function countPicked( section: DraftSection ) {

  return section.drafts.filter( draft => picked.value.includes( draft )).length

}

async function review() {

  await settle()

  if ( hasUnsaved())
    return

  isChecking.value = true

  // A version that is chosen by now needs no second question

  const isSent = await sendDrafts()

  if ( isSent )
    await checkPicked()

  isChecking.value  = false
  isReviewing.value = isSent && !isBlocked.value

}

async function undo( draft: Draft ) {

  const page = getPageChange( draft )

  // Nothing else holds a new page, so this can't be undone. And nobody should lose their work to a wrong click.

  if (( page?.action === 'create' || !draft.isOwn ) && confirming.value !== getDraftKey( draft )) {

    confirming.value = getDraftKey( draft )
    return

  }

  confirming.value = ''

  const isOpen = page?.action === 'create' && isCurrentPage( draft )

  undoing.value = draft

  await undoDraft( draft )

  if ( isOpen && !drafts.value.some( item => getDraftKey( item ) === getDraftKey( draft )))
    await leavePage( page!.path )

  undoing.value = undefined

}

// A problem is settled in the list

watch( isBlocked, () => {

  if ( isBlocked.value )
    isReviewing.value = false

})

// Nothing left to publish needs no form

watch(() => drafts.value.length, count => {

  if ( !count && side.value === 'changes' )
    emit( 'done' )

})

// Others may have changed something since the last save here

onMounted(() => {
  sendDrafts().then( loadDrafts ).catch(() => undefined )
  loadPreviewLink().catch(() => undefined )
})

</script>

<template>

  <PublishReview v-if="isReviewing" @back="isReviewing = false" @published="isReviewing = false" />

  <PreviewPanel v-else-if="isSharing" @back="isSharing = false" />

  <div v-else class="alchemy-publish">

    <!-- Without publishing, there is no history either -->

    <PanelSwitch v-if="canPublish" label="Show" :items="SIDES" :value="side" @choose="chosen => side = chosen" />

    <HistoryList v-if="side === 'history'" class="alchemy-scroll" />

    <section v-else class="alchemy-scroll" aria-label="Changes">

      <h2 v-if="!canPublish">Changes</h2>

      <p v-if="!drafts.length" class="al-empty">Nothing to publish</p>

      <div v-for="section in sections" :key="getSectionKey( section )" class="al-section">

        <div v-if="hasHeadings" class="al-heading">

          <component :is="canPublish ? 'label' : 'div'" class="al-who">

            <TickBox
              v-if="canPublish"
              :disabled="isBusy"
              :is-mixed="countPicked( section ) > 0 && countPicked( section ) < section.drafts.length"
              :model-value="countPicked( section ) === section.drafts.length"
              @update:model-value="isOn => setPicked( section.drafts, isOn )"
            />

            <EditorFace :name="section.name" :size="24" :picture="section.picture" :is-assistant="section.isAssistant" />

            <h3>{{ describeOwner( section ) }}</h3>

          </component>

          <EditorButton v-if="section.isAssistant && clearing !== getSectionKey( section )" :disabled="isBusy" @click="clearing = getSectionKey( section )">Undo all</EditorButton>

        </div>

        <ConfirmRow
          v-if="clearing === getSectionKey( section )"
          class="al-clear"
          action="Undo"
          :question="describeCount( section )"
          @cancel="clearing = ''"
          @confirm="() => clear( section )"
        />

        <ul>

          <li v-for="draft in section.drafts" :key="getDraftKey( draft )">

            <!-- Someone else changed the same -->

            <div v-if="isConflict( issues[getDraftKey( draft )] )" class="al-change">

              <TickBox
                label="Publish this change"
                :disabled="isBusy"
                :model-value="picked.includes( draft )"
                @update:model-value="isOn => setPicked( [ draft ], isOn )"
              />

              <fieldset :disabled="isBusy || !picked.includes( draft )">

                <legend>Someone else changed this too. Which one stays?</legend>

                <label v-for="choice in ( [ 'mine', 'theirs' ] as const )" :key="choice" class="al-version">

                  <input
                    v-model="choices[getDraftKey( draft )]"
                    type="radio"
                    class="alchemy-hidden"
                    :value="choice"
                    :name="getDraftKey( draft )"
                  >

                  <span class="al-whose">

                    {{ choice === 'theirs' ? 'Theirs' : describeAuthor( draft ) }}

                    <EditorIcon v-if="choices[getDraftKey( draft )] === choice" name="check" :size="16" />

                  </span>

                  <DraftValue
                    v-if="choice === 'mine'"
                    :text="describeChange( draft, issues[getDraftKey( draft )]!.parts?.mine ?? draft.value )"
                    :image="getImage( draft, draft.value )"
                  />

                  <DraftValue v-else :text="describeOther( draft, issues[getDraftKey( draft )]! )" :image="getImage( draft, issues[getDraftKey( draft )]!.theirs )" />

                </label>

              </fieldset>

            </div>

            <!-- Before and after -->

            <template v-else>

              <div class="al-change">

                <component :is="canPublish ? 'label' : 'div'" class="al-pick">

                  <TickBox
                    v-if="canPublish"
                    :disabled="isBusy"
                    :model-value="picked.includes( draft )"
                    @update:model-value="isOn => setPicked( [ draft ], isOn )"
                  />

                  <span class="al-words">

                    <small v-if="getHeading( draft )">{{ getHeading( draft ) }}</small>

                    <DraftValue
                      v-if="describeBefore( draft )"
                      is-old
                      :text="describeBefore( draft )!"
                      :image="getImage( draft, draft.base )"
                    />

                    <DraftValue :text="describeChange( draft, draft.value )" :image="getImage( draft, draft.value )" />

                    <small v-if="describeLinks( draft )">{{ describeLinks( draft ) }}</small>

                    <small v-if="draft.replaced">Replaces what {{ draft.replaced.isOwn ? 'you' : draft.replaced.name }} wrote</small>

                  </span>

                </component>

                <EditorButton
                  v-if="confirming !== getDraftKey( draft )"
                  class="al-undo"
                  icon="undo"
                  label="Undo this change"
                  :disabled="isBusy || undoing === draft"
                  @click="() => undo( draft )"
                />

              </div>

              <ConfirmRow
                v-if="confirming === getDraftKey( draft )"
                :action="getPageChange( draft )?.action === 'create' ? 'Delete' : 'Undo'"
                :question="getPageChange( draft )?.action === 'create' ? 'Delete for good?' : `Undo what ${describeAuthor( draft )} did?`"
                @cancel="confirming = ''"
                @confirm="() => undo( draft )"
              />

              <p v-if="issues[getDraftKey( draft )]" role="alert">{{ issues[getDraftKey( draft )]!.message }}</p>

            </template>

          </li>

        </ul>

      </div>

    </section>

    <footer v-if="editor && side === 'changes' && drafts.length">

      <EditorButton is-outlined class="al-share" :title="previewLink ? 'Shared now' : 'Show the changes to someone who can\'t sign in'" @click="isSharing = true">

        Preview link

        <span v-if="previewLink" class="al-dot" />

      </EditorButton>

      <EditorButton v-if="canPublish" look="main" :disabled="isBusy || isBlocked" @click="review">{{ publishLabel }}</EditorButton>

    </footer>

  </div>

</template>

<style scoped>

.alchemy-publish {
  display: flex;
  flex-direction: column;
}

h2 {
  margin: 0;
  color: inherit;
  font: 500 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
}

/* Who made the changes stands out, and a thin line is enough between two editors */

.al-section + .al-section {
  padding-top: 16px;
  border-top: 1px solid var(--al-line);
}

.al-heading {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 28px;
  margin: 0 0 8px;
}

.al-heading > .alchemy-button {
  padding: 0 7px;
}

.al-who {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin: 0;
}

.al-clear {
  margin: 0 0 12px;
}

h3 {
  overflow: hidden;
  min-width: 0;
  margin: 0;
  color: var(--al-ink);
  text-overflow: ellipsis;
  white-space: nowrap;
  font: 600 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
}

label.al-who,
label.al-pick {
  cursor: pointer;
}

ul {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  display: grid;
  gap: 6px;
  min-width: 0;
  margin: 0;
  font-size: 13px;
  line-height: 18px;
}

.al-change {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.al-pick {
  display: flex;
  flex: 1;
  align-items: flex-start;
  gap: 8px;
  min-width: 0;
  margin: 0;
}

.al-words {
  display: grid;
  flex: 1;
  gap: 2px;
  min-width: 0;
}

small {
  color: var(--al-help);
  font-size: 12px;
  line-height: 16px;
}

.al-undo {
  height: 28px;
}

.al-undo.al-is-icon {
  width: 28px;
}

p {
  margin: 0;
  color: var(--al-red);
}

.al-empty {
  color: var(--al-help);
  font-size: 13px;
}

/* ---- [ TWO VERSIONS ] */

fieldset {
  display: grid;
  flex: 1;
  gap: 6px;
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}

legend {
  float: left;
  margin: 0;
  padding: 0;
  font-weight: 500;
}

fieldset:disabled {
  opacity: 0.5;
}

.al-version {
  position: relative;
  display: grid;
  gap: 2px;
  margin: 0;
  padding: 7px 10px;
  border: 1.5px solid var(--al-edge);
  border-radius: 8px;
  background: var(--al-paper);
  cursor: pointer;
}

.al-version:has(input:checked) {
  border-color: #6d5ae6;
}

.al-version:has(input:focus-visible) {
  outline: 2px solid #6d5ae6;
  outline-offset: 2px;
}

.al-whose {
  display: flex;
  justify-content: space-between;
  color: var(--al-help);
  font-size: 12px;
}

.al-whose .alchemy-icon {
  color: var(--al-accent);
}

/* ---- [ PUBLISHING ] */

footer {
  display: flex;
  flex: none;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid var(--al-line);
}

footer button {
  height: 34px;
}

footer .al-main {
  flex: 1;
}

.al-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--al-accent);
}

@media (max-width: 640px) {

  .al-undo,
  footer button {
    height: var(--al-tap);
  }

  .al-undo.al-is-icon {
    width: var(--al-tap);
  }

}

</style>
