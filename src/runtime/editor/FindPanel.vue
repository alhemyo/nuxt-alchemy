<script setup lang="ts">

import { getLabel } from './values'
import { waitFor } from './steps'
import { findLocale } from './pages'
import { siteLocales } from './todo'
import { contentVersion } from './content'
import { find, found, search, openPlace } from './find'
import { MAX_WORDS, MIN_WORDS } from '../shared/words'
import { ref, watch, computed, onMounted, useTemplateRef } from 'vue'

import PageRow from './PageRow.vue'
import PageGroup from './PageGroup.vue'
import EditorIcon from './EditorIcon.vue'

import type { FoundPage } from '../types'

/** Someone is still typing. */

const PAUSE = 250

/** More would take long to show, and nobody reads that far. */

const MAX_PLACES = 100

const input   = useTemplateRef<HTMLInputElement>( 'input' )
const problem = ref( '' )

// The language of the page that is open comes first

const pages = computed(() => {

  const locale = findLocale()
  const isOwn  = ( page: FoundPage ) => !page.locale || page.locale === locale
  const all    = found.value ?? []

  let left = MAX_PLACES

  return [ ...all.filter( isOwn ), ...all.filter( page => !isOwn( page )) ].flatMap( page => {

    const places = page.places.slice( 0, left )

    left -= places.length

    return places.length ? [{ ...page, places }] : []

  })

})

const total  = computed(() => ( found.value ?? [] ).reduce(( sum, page ) => sum + page.places.length, 0 ))
const isMore = computed(() => total.value > MAX_PLACES )

function getNote({ locale, isHidden }: FoundPage ) {

  return [ siteLocales.value.length > 1 && locale?.toUpperCase(), isHidden && 'Hidden' ].filter( Boolean ).join( ', ' )

}

async function load() {

  try {

    await find()

    problem.value = ''

  }
  catch {

    problem.value = 'Couldn\'t search. Try again.'

  }

}

watch( search, ( words, _, onCleanup ) => {

  const timer = setTimeout( load, words.trim().length < MIN_WORDS ? 0 : PAUSE )

  onCleanup(() => clearTimeout( timer ))

})

// What was changed may not have the words anymore

watch( contentVersion, load )

onMounted(() => {

  load()

  // It can only have the focus once the panel begins to slide out

  waitFor(() => {

    input.value?.focus({ preventScroll: true })

    return !input.value || document.activeElement === input.value || undefined

  })

  input.value?.select()

})

</script>

<template>

  <section class="alchemy-find" aria-label="Find">

    <label>

      <EditorIcon name="find" :size="16" />

      <input
        ref="input"
        v-model="search"
        type="text"
        class="alchemy-field"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        aria-label="Find on the site"
        placeholder="Find on the site"
        :maxlength="MAX_WORDS"
      >

    </label>

    <div class="al-list">

      <p v-if="problem" role="alert" class="al-problem">{{ problem }}</p>

      <p v-else-if="found" role="status" :class="{ 'alchemy-hidden': total }">{{ total ? `${total} found` : 'Nothing found' }}</p>

      <PageGroup
        v-for="page in pages"
        :key="`${page.collection}/${page.id}`"
        :note="getNote( page )"
        :title="page.title || getLabel( page.name )"
      >

        <PageRow v-for="( place, index ) in page.places" :key="index" @click="openPlace( page, place )">

          <span class="al-words">{{ place.before }}<mark>{{ place.words }}</mark>{{ place.after }}</span>

        </PageRow>

      </PageGroup>

      <p v-if="isMore">These are the first {{ MAX_PLACES }} of {{ total }}</p>

    </div>

  </section>

</template>

<style scoped>

.alchemy-find {
  display: flex;
  flex-direction: column;
}

label {
  position: relative;
  display: block;
  flex: none;
  margin: 8px 16px;
}

label .alchemy-icon {
  position: absolute;
  top: 50%;
  left: 9px;
  color: var(--al-help);
  pointer-events: none;
  transform: translateY(-50%);
}

.alchemy-ui label .alchemy-field {
  padding-left: 32px;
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

/* Two lines are enough to know the place */

.al-words {
  display: -webkit-box;
  flex: 1;
  min-width: 0;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
}

mark {
  padding: 0;
  background: none;
  color: var(--al-accent);
  font-weight: 600;
}

p {
  margin: 0;
  padding: 0 8px;
  color: var(--al-mute);
}

.al-problem {
  color: var(--al-red);
}

</style>
