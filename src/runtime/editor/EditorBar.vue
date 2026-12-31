<script setup lang="ts">

import { drafts, loadDrafts, followAssistants } from './drafts'
import { endSteps } from './steps'
import { todo, loadTodo } from './todo'
import { sendUnsent } from './unsent'
import { hasAssistants } from './assistants'
import { hasPageSettings } from './details'
import { useNuxtApp } from '#imports'
import { needsLook, loadSiteCheck } from './site-check'
import { isEditMode } from '../shared/mode'
import { contentVersion } from './content'
import { getSiteApp, loadPage } from './pages'
import { hideMarks, lightUpMarks } from './marks'
import { loadDetails, isEditablePage, shownDocuments } from './details'
import { isIos, isDark, isPhone, startTheme, toggleTheme } from './theme'

import {
  closeBar,
  isBarOpen,
  openPanel,
  settingsScope,
  settingsLocale
} from './panels'

import {
  ref,
  watch,
  computed,
  onMounted,
  useTemplateRef,
  onBeforeUnmount,
  defineAsyncComponent
} from 'vue'

import {
  editor,
  settle,
  settings,
  loginPath,
  canPublish,
  hasUnsaved,
  saveState,
  reportSave
} from './state'

import PageNote from './PageNote.vue'
import BarButton from './BarButton.vue'
import FindPanel from './FindPanel.vue'
import EditorFace from './EditorFace.vue'
import TodoPanel from './TodoPanel.vue'
import EditorLogo from './EditorLogo.vue'
import StatusPill from './StatusPill.vue'
import BarBackdrop from './BarBackdrop.vue'
import PencilLayer from './PencilLayer.vue'
import PublishPanel from './PublishPanel.vue'
import SettingsPanel from './SettingsPanel.vue'

import type { Panel } from './panels'

/** Only while someone develops the site. A build leaves the file out. */

const isDevelopment = import.meta.dev
const CheckPanel    = import.meta.dev ? defineAsyncComponent(() => import( './CheckPanel.vue' )) : undefined

/** As long as the form needs to slide out. */

const SLIDE = 320

const element = useTemplateRef<HTMLElement>( 'element' )

/** Stays while the form slides away, or it would be empty on its way. */

const shownPanel = ref<Panel>()

const hasSettings  = computed(() => settings.value.length > 0 || hasPageSettings.value || hasAssistants.value )
const publishLabel = computed(() => !drafts.value.length ? 'History' : canPublish.value ? 'Publish' : 'Changes' )

// ---- [ THE BUMP ]

const bump = computed(() => isPhone.value ? { width: 28, height: 92, face: 22 } : { width: 32, height: 100, face: 24 })

/** The line leaves the edge, goes around the circle, and comes back. */

const curve = computed(() => {

  const { width, height } = bump.value

  const edge = width + 0.75
  const [ a, b, c, d ] = [ 0.23, 0.22, 0.78, 0.77 ].map( part => Math.round( height * part ))

  return `M${edge} 1C${edge} ${a} 1 ${b} 1 ${height / 2}C1 ${c} ${edge} ${d} ${edge} ${height - 1}`

})

// ---- [ OPENING AND CLOSING ]

function open() {

  isBarOpen.value = true

}

function handleEnter( event: PointerEvent ) {

  if ( event.pointerType === 'mouse' )
    open()

}

/** Without a form, the bar only stays for as long as the pointer is on it. */

function handleLeave( event: PointerEvent ) {

  if ( event.pointerType === 'mouse' && !openPanel.value )
    closeBar()

}

function handleFocusOut( event: FocusEvent ) {

  if ( !openPanel.value && event.relatedTarget && !element.value?.contains( event.relatedTarget as Node ))
    closeBar()

}

async function handlePointerDown( event: PointerEvent ) {

  if ( !isBarOpen.value || element.value?.contains( event.target as Node ) || ( event.target as Element ).closest( '.alchemy-status' ))
    return

  await settle()

  if ( !hasUnsaved())
    closeBar()

}

async function togglePanel( name: Panel ) {

  await settle()

  if ( hasUnsaved())
    return

  endSteps()

  settingsScope.value  = 'page'
  settingsLocale.value = undefined
  openPanel.value      = openPanel.value === name ? undefined : name

}

watch( openPanel, ( name, _, onCleanup ) => {

  if ( name ) {

    shownPanel.value = name
    return

  }

  const timer = setTimeout(() => shownPanel.value = undefined, SLIDE )

  onCleanup(() => clearTimeout( timer ))

})

// ---- [ ACTIONS ]

async function toggleEditMode() {

  await settle()

  if ( hasUnsaved())
    return

  isEditMode.value = !isEditMode.value

  endSteps()
  reportSave( 'idle' )
  closeBar()

}

async function signOut() {

  // Whatever waits here would be out of reach, for others too

  if ( !await sendUnsent())
    return

  await $fetch( '/api/_alchemy/logout', { method: 'POST' })

  // A fresh page is the simplest proof that no draft stays behind

  window.location.reload()

}

function getLoginAddress() {

  return `${loginPath.value}?to=${encodeURIComponent( window.location.pathname + window.location.search )}`

}

// ---- [ LOADING ]

const getPath = () => getSiteApp().$router.currentRoute.value.path

// Other editors add drafts too, so the list is loaded again after every save

watch(() => saveState.status, status => {

  if ( status === 'saved' )
    loadDrafts().catch(() => undefined )

})

watch([ getPath, contentVersion ], () => loadPage().catch(() => undefined ), { immediate: true })

// The bar says if something is left to do. It is looked for once someone can see it, and only again after a change.

let knownVersion = -1

watch([ isBarOpen, contentVersion ], ([ isShown, version ]) => {

  if ( !isShown || knownVersion === version || openPanel.value === 'todo' )
    return

  knownVersion = version
  loadTodo().catch(() => undefined )

})

if ( import.meta.dev ) {

  // GitHub and Google are only asked once someone looks at the bar

  const stop = watch( isBarOpen, isShown => {

    if ( !isShown )
      return

    stop()
    loadSiteCheck().catch(() => undefined )

  })

}

// What the page shows is only known once it is there

watch([ getPath, contentVersion, () => shownDocuments.value.join() ], () => loadDetails().catch(() => undefined ), { flush: 'post', immediate: true })

// Another page has other settings

watch( getPath, () => {
  endSteps()
  closeBar()
})

// ---- [ MARKS ]

// Whoever starts editing sees at once what can be changed, and again on every page they go to

watch( isEditMode, isOn => isOn ? lightUpMarks() : hideMarks(), { flush: 'post' })

const stopMarks = useNuxtApp().hook( 'page:finish', () => {

  if ( isEditMode.value )
    lightUpMarks()

})

onBeforeUnmount( stopMarks )

// ---- [ PAGES WITHOUT EDITING ]

/** Between two pages, there can be a moment without either. */

const PAGE_CHANGE = 300

const isShown = ref( isEditablePage.value )

watch( isEditablePage, ( isEditable, _, onCleanup ) => {

  if ( isEditable ) {

    isShown.value = true
    return

  }

  const timer = setTimeout(() => {

    isShown.value    = false
    isEditMode.value = false
    closeBar()

  }, PAGE_CHANGE )

  onCleanup(() => clearTimeout( timer ))

})

startTheme()
loadDrafts().catch(() => undefined )

const handleReturn = () => void followAssistants().catch(() => undefined )

onMounted(() => {
  document.addEventListener( 'pointerdown', handlePointerDown )
  document.addEventListener( 'visibilitychange', handleReturn )
})

onBeforeUnmount(() => {
  document.removeEventListener( 'pointerdown', handlePointerDown )
  document.removeEventListener( 'visibilitychange', handleReturn )
})

</script>

<template>

  <StatusPill :class="{ 'al-is-beside-bar': isBarOpen && !openPanel, 'al-is-above-bar': isBarOpen && openPanel }" />

  <PencilLayer v-if="isEditMode" />

  <PageNote v-if="isEditMode" />

  <BarBackdrop v-if="isShown && isIos && isPhone" />

  <aside
    v-if="isShown"
    ref="element"
    class="alchemy-ui alchemy-bar"
    :class="{ 'al-is-open': isBarOpen, 'al-is-wide': openPanel, 'al-is-editing': isEditMode, 'al-is-raised': isIos && isPhone }"
    aria-label="Editor"
    @focusout="handleFocusOut"
    @pointerenter="handleEnter"
    @pointerleave="handleLeave"
    @keydown.esc="closeBar"
  >

    <!-- The bump on the edge -->

    <button
      type="button"
      class="al-bump"
      aria-label="Editor"
      :title="editor?.email"
      :style="{ width: `${bump.width + 1}px`, height: `${bump.height}px` }"
      :aria-expanded="isBarOpen"
      @click="open"
    >

      <svg aria-hidden="true" :style="{ width: `${bump.width + 2}px`, height: `${bump.height}px` }" :viewBox="`0 0 ${bump.width + 2} ${bump.height}`">

        <path class="al-fill" :d="`${curve}H${bump.width + 2}V1Z`" />

        <path class="al-line" :d="curve" />

      </svg>

      <span class="al-face">

        <EditorFace :name="editor?.name ?? ''" :size="bump.face" :picture="editor?.picture" />

        <span v-if="drafts.length" class="al-badge" />

      </span>

    </button>

    <!-- The bar behind it -->

    <div class="al-body">

      <div class="al-content">

        <EditorLogo class="al-logo" :is-named="Boolean( openPanel )" />

        <!-- Form -->

        <div class="al-drawer">

          <PublishPanel v-if="shownPanel === 'publish'" class="al-panel" @done="closeBar" />

          <FindPanel v-else-if="shownPanel === 'find'" class="al-panel" />

          <TodoPanel v-else-if="shownPanel === 'todo'" class="al-panel" />

          <SettingsPanel v-else-if="shownPanel === 'settings'" class="al-panel" />

          <component :is="CheckPanel" v-else-if="CheckPanel && shownPanel === 'check'" class="al-panel" />

        </div>

        <!-- Icons -->

        <div class="al-column">

          <BarButton
            :icon="isEditMode ? 'check' : 'pen'"
            :class="{ 'al-done': isEditMode }"
            :label="isEditMode ? 'Done' : 'Edit'"
            :has-tip="!openPanel"
            @click="toggleEditMode"
          />

          <BarButton
            icon="find"
            label="Find"
            :has-tip="!openPanel"
            :is-active="openPanel === 'find'"
            :aria-expanded="openPanel === 'find'"
            @click="togglePanel( 'find' )"
          />

          <BarButton
            v-if="drafts.length || ( canPublish && editor )"
            :icon="drafts.length ? 'send' : 'clock'"
            :count="drafts.length"
            :label="publishLabel"
            :has-tip="!openPanel"
            :is-active="openPanel === 'publish'"
            :aria-expanded="openPanel === 'publish'"
            @click="togglePanel( 'publish' )"
          />

          <BarButton
            icon="todo"
            label="To do"
            :has-dot="todo.length > 0"
            :has-tip="!openPanel"
            :is-active="openPanel === 'todo'"
            :aria-expanded="openPanel === 'todo'"
            @click="togglePanel( 'todo' )"
          />

          <BarButton
            v-if="hasSettings"
            icon="cog"
            label="Settings"
            :has-tip="!openPanel"
            :is-active="openPanel === 'settings'"
            :aria-expanded="openPanel === 'settings'"
            @click="togglePanel( 'settings' )"
          />

          <div class="al-foot">

            <!-- For the developer -->

            <BarButton
              v-if="isDevelopment"
              is-quiet
              icon="wrench"
              label="Site check"
              :has-dot="needsLook"
              :has-tip="!openPanel"
              :is-active="openPanel === 'check'"
              :aria-expanded="openPanel === 'check'"
              @click="togglePanel( 'check' )"
            />

            <BarButton
              is-quiet
              :icon="isDark ? 'sun' : 'moon'"
              :label="isDark ? 'Light' : 'Dark'"
              :has-tip="!openPanel"
              @click="toggleTheme"
            />

            <BarButton
              v-if="editor"
              is-quiet
              icon="out"
              label="Sign out"
              :has-tip="!openPanel"
              @click="signOut"
            />

            <BarButton
              v-else
              is-quiet
              icon="signIn"
              label="Sign in"
              :href="getLoginAddress()"
              :has-tip="!openPanel"
            />

          </div>

        </div>

      </div>

    </div>

  </aside>

</template>

<style>

/* Not scoped: every part of the editor uses these, also the ones on the page itself */

/* The panel is in the site's own page, so a site's rules for `h2`, `button` or `*` would reach it too. This takes
   everything back to what the browser does by itself. The `:not()` is always true. It counts as eight elements, which is
   more than such rules have and less than one class, so whatever the editor sets for itself still wins. Browsers treat
   some attributes as styles, which this would also take away, so what needs those is left out. So is the hidden sample
   that `looks.ts` reads the look of the site from. */

:where(.alchemy-ui, .alchemy-ui :not(svg, svg *, [hidden] *, [draggable], [contenteditable])):not(i i i i i i i i),
:where(.alchemy-ui, .alchemy-ui :not([hidden] *)):not(i i i i i i i i)::before,
:where(.alchemy-ui, .alchemy-ui :not([hidden] *)):not(i i i i i i i i)::after {
  all: revert;
}

.alchemy-ui [hidden] {
  display: none;
}

/* From those, only what sites often set is taken back. The rest of a drawing is in its attributes. */

:where(.alchemy-ui :is(svg, svg *, [draggable], [contenteditable])):not(i i i i i i i i) {
  float: none;
  min-width: auto;
  max-width: none;
  min-height: auto;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  box-shadow: none;
  letter-spacing: inherit;
  text-align: inherit;
  text-indent: inherit;
  text-shadow: inherit;
  text-transform: inherit;
  word-spacing: inherit;
  opacity: 1;
}

:where(.alchemy-ui svg *):not(i i i i i i i i) {
  fill: inherit;
  stroke: inherit;
}

.alchemy-ui {
  --al-ink: #1c1a27;
  --al-mute: #5d5875;
  --al-help: #77718f;
  --al-accent: #5b48d6;
  --al-red: #b3261e;
  --al-line: #e4e2ec;
  --al-edge: #b5b0c6;
  --al-field: #cbc7d8;
  --al-shade: #eceaf4;
  --al-hover: #f1eff8;
  --al-paper: #fff;
  --al-face: #1c1a27;
  --al-tip: #1c1a27;
  --al-tip-text: #fff;
  --al-off: #e4e2ec;
  --al-off-text: #5d5875;
  --al-raised: #fff;
  --al-track: #8f8aa6;
  --al-pop: #dcd9e6;
  --al-todo: #b8741a;

  /* Sizes of text and of what is tapped on a phone. The bar has smaller ones. */

  --al-text: 14px;
  --al-tap: 44px;
  --al-pad: 9px 10px;
  --al-input: 16px;

  color: var(--al-ink);
  color-scheme: light;
  font: 400 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
  text-align: left;
  text-indent: 0;
  text-shadow: none;
  text-transform: none;
  white-space: normal;
  word-spacing: normal;
  cursor: auto;
}

[data-alchemy-dark] .alchemy-ui {
  --al-ink: #f1eff8;
  --al-mute: #b7b2c9;
  --al-help: #9f99b6;
  --al-accent: #b3a7ff;
  --al-red: #ff9189;
  --al-line: #393549;
  --al-edge: #575270;
  --al-field: #4d4863;
  --al-shade: #14121c;
  --al-hover: #312e40;
  --al-paper: #1f1d2a;
  --al-face: #4a4562;
  --al-tip: #f1eff8;
  --al-tip-text: #1c1a27;
  --al-off: #35314a;
  --al-off-text: #a7a1bc;
  --al-raised: #322e43;
  --al-track: #767090;
  --al-pop: #3d394f;
  --al-todo: #e0a04c;

  color-scheme: dark;
}

.alchemy-ui,
.alchemy-ui *,
.alchemy-ui *::before,
.alchemy-ui *::after {
  box-sizing: border-box;
}

/* Only for screen readers */

.alchemy-hidden {
  position: absolute;
  overflow: hidden;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
  white-space: nowrap;
}

/* What can be changed on the page. A faint line shows where, and `marks.ts` lights all of them up for a moment. */

@property --al-light {
  syntax: '<percentage>';
  inherits: true;
  initial-value: 40%;
}

/* A page can let clicks through to what is behind its words. While they are edited, the words get them. */

.alchemy-spot,
:where(.alchemy-ui) {
  pointer-events: auto;
}

/* Mixed with the colour of the text, the line can also be seen on a dark part of the site. It is close, so two texts
   above each other don't share a line. */

.alchemy-spot {
  --al-mark: color-mix(in srgb, #6d5ae6 60%, currentcolor);

  cursor: pointer;
  outline: 1px solid color-mix(in srgb, var(--al-mark) var(--al-light, 40%), transparent);
  outline-offset: 2px;
}

:where(.alchemy-spot) {
  border-radius: 3px;
}

.alchemy-spot:hover {
  outline: 1.5px solid var(--al-mark);
  outline-offset: 5px;
}

.alchemy-spot.alchemy-untranslated {
  outline: 1.5px solid #c98a3a;
  outline-offset: 5px;
}

.alchemy-spot:focus,
.alchemy-spot[aria-expanded='true'] {
  outline: 1.5px solid #6d5ae6;
  outline-offset: 5px;
}

.alchemy-spot[aria-invalid='true'] {
  outline: 1.5px solid #d92d20;
  outline-offset: 5px;
}

/* What isn't translated yet, wherever it is on the page. A place of its own in the project counts more. */

:where(.alchemy-untranslated) {
  position: relative;
}

/* It says enough, so there is no pencil in the same corner */

.alchemy-untranslated {
  anchor-name: none !important;
}

.alchemy-untranslated::after {
  position: absolute;
  right: -6px;
  bottom: calc(100% + 6px);
  z-index: 1;
  display: block;
  width: auto;
  height: auto;
  margin: 0;
  padding: 3px 7px;
  border-radius: 6px 6px 0 0;
  background: #fdf1df;
  color: #7a4705;
  content: 'Not translated yet';
  font: 500 12px/1.2 system-ui, sans-serif;
  letter-spacing: normal;
  text-indent: 0;
  text-transform: none;
  white-space: nowrap;
  opacity: 1;
  pointer-events: none;
}

.alchemy-untranslated[data-alchemy-noted]::after {
  content: none;
}

</style>

<style scoped>

.alchemy-bar {
  --al-side: var(--al-edge);
  --al-fill: var(--al-shade);
  --al-form: 380px;

  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 2147483000;
  display: flex;
  margin: 0;
  padding: 0;
  transform: translateX(calc(100% - 4px));
  touch-action: manipulation;
  transition: transform 0.32s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.al-is-open {
  transform: none;
}

/* Safari paints over what is behind its buttons when a wide bar touches them */

.al-is-raised {
  bottom: 4px;
}

.al-is-editing {
  --al-side: #6d5ae6;
}

.al-is-wide {
  --al-fill: var(--al-paper);
}

/* ---- [ BUMP ] */

.al-bump {
  position: absolute;
  top: 50%;
  right: calc(100% - 1px);
  z-index: 1;
  min-width: 0;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  box-shadow: none;
  cursor: pointer;
  transform: translateY(-50%);
}

.al-bump:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 2px;
}

.al-bump svg {
  position: absolute;
  top: 0;
  left: 0;
  display: block;
  max-width: none;
  stroke: none;
}

.al-fill {
  fill: var(--al-fill);
  transition: fill 0.2s;
}

.al-line {
  fill: none;
  stroke: var(--al-side);
  stroke-width: 1.5;
}

.al-face {
  position: absolute;
  top: 50%;
  right: 3px;
  transform: translateY(-50%);
}

.al-badge {
  position: absolute;
  top: -2px;
  right: -1px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #6d5ae6;
  box-shadow: 0 0 0 2px var(--al-paper);
}

/* ---- [ BAR ] */

.al-body {
  position: relative;
  display: flex;
  border-left: 1.5px solid var(--al-side);
  background: var(--al-fill);
  transition: background-color 0.2s;
}

.al-content {
  display: flex;
  visibility: hidden;
  transition: visibility 0.32s;
}

.al-is-open .al-content {
  visibility: visible;
}

.al-logo {
  position: absolute;
  top: 12px;
  left: 12px;
  z-index: 3;
  pointer-events: none;
  transition: left 0.32s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.al-is-wide .al-logo {
  left: 16px;
}

.al-drawer {
  flex: none;
  width: 0;
  overflow: hidden;
  visibility: hidden;
  transition: width 0.32s cubic-bezier(0.2, 0.8, 0.2, 1), visibility 0.32s;
}

.al-is-wide .al-drawer {
  width: var(--al-form);
  visibility: visible;
}

.al-panel {
  width: var(--al-form);
  height: 100%;
  padding-top: 48px;
  animation: alchemy-in 0.25s ease-out;
}

@keyframes alchemy-in {

  from {
    opacity: 0;
  }

}

/* A width, as Safari doesn't count a flex basis when it sizes the bar */

.al-column {
  position: relative;
  z-index: 2;
  display: flex;
  flex: none;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  width: 48px;
  background: var(--al-shade);
}

.al-done {
  color: var(--al-accent);
}

.al-foot {
  position: absolute;
  bottom: 8px;
  display: grid;
  gap: 4px;
}

@media (max-width: 640px) {

  /* Leaves room for the icons, the bump and a bit of the page */

  .alchemy-bar {
    --al-form: min(380px, 100vw - 88px);
    --al-text: 13px;
    --al-tap: 36px;
    --al-pad: 7px 8px;
    --al-input: 13px;
  }

}

@media (prefers-reduced-motion: reduce) {

  .alchemy-bar,
  .alchemy-bar * {
    animation: none;
    transition: none;
  }

}

</style>
