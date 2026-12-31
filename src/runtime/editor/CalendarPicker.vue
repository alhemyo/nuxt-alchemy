<script setup lang="ts">

import { ref, computed, nextTick, useTemplateRef } from 'vue'

import EditorIcon from './EditorIcon.vue'
import EditorButton from './EditorButton.vue'

const props = defineProps<{
  min?:  string
  max?:  string
  label: string
}>()

/** A day, such as `2027-03-01`. Empty without one. */

const day = defineModel<string>({ required: true })

/** Years that are shown at once, in rows of four. */

const YEARS = 20

const WEEK = [ 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su' ]

const monthName = new Intl.DateTimeFormat( 'en', { year: 'numeric', month: 'long', timeZone: 'UTC' })
const dayName   = new Intl.DateTimeFormat( 'en', { dateStyle: 'full', timeZone: 'UTC' })

/** First day of the month that is shown. */

const month = ref( getStart())

const title       = useTemplateRef<HTMLButtonElement>( 'title' )
const firstYear   = ref( 0 )
const isYearsOpen = ref( false )

function getStart() {

  const now   = new Date()
  const start = day.value ? new Date( `${day.value}T00:00:00Z` ) : new Date( Date.UTC( now.getFullYear(), now.getMonth(), now.getDate()))

  return new Date( Date.UTC( start.getUTCFullYear(), start.getUTCMonth(), 1 ))

}

const days = computed(() => {

  const year  = month.value.getUTCFullYear()
  const index = month.value.getUTCMonth()
  const count = new Date( Date.UTC( year, index + 1, 0 )).getUTCDate()

  return Array.from({ length: count }, ( _, position ) => {
    const date  = new Date( Date.UTC( year, index, position + 1 ))
    const value = date.toISOString().slice( 0, 10 )
    return { value, name: dayName.format( date ), number: position + 1, isOff: Boolean(( props.min && value < props.min ) || ( props.max && value > props.max )) }
  })

})

/** Weeks start on Monday. */

const offset = computed(() => ( month.value.getUTCDay() + 6 ) % 7 + 1 )

/** Goes to the next months, or to the next years while those are shown. */

function turn( by: number ) {

  if ( isYearsOpen.value )
    firstYear.value += by * YEARS
  else
    month.value = new Date( Date.UTC( month.value.getUTCFullYear(), month.value.getUTCMonth() + by, 1 ))

}

// ---- [ YEARS ]

const years = computed(() => Array.from({ length: YEARS }, ( _, position ) => {

  const year = firstYear.value + position

  return { year, isOff: Boolean(( props.min && year < getYear( props.min )) || ( props.max && year > getYear( props.max ))) }

}))

function getYear( value: string ) {

  return Number( value.slice( 0, 4 ))

}

function toggleYears() {

  isYearsOpen.value = !isYearsOpen.value

  // The year that is open is in the middle, with some before and after it

  firstYear.value = month.value.getUTCFullYear() - YEARS / 2 + 1

}

async function chooseYear( year: number ) {

  // The same month may have no day to choose in the first or last year that is allowed

  const chosen = new Date( Date.UTC( year, month.value.getUTCMonth(), 1 )).toISOString().slice( 0, 7 )
  const first  = props.min?.slice( 0, 7 ) ?? chosen
  const last   = props.max?.slice( 0, 7 ) ?? chosen

  month.value       = new Date( `${chosen < first ? first : chosen > last ? last : chosen}-01T00:00:00Z` )
  isYearsOpen.value = false

  // The button of the year is gone, and the keyboard has to stay in here

  await nextTick()

  title.value?.focus()

}

</script>

<template>

  <div class="alchemy-calendar" role="group" :aria-label="label">

    <div class="al-head">

      <EditorButton icon="left" :label="isYearsOpen ? 'Earlier years' : 'Month before'" @click="turn( -1 )" />

      <button
        ref="title"
        type="button"
        class="al-title"
        title="Choose a year"
        :aria-expanded="isYearsOpen"
        @click="toggleYears"
      >

        <span aria-live="polite">{{ monthName.format( month ) }}</span>

        <EditorIcon name="chevron" :size="14" />

      </button>

      <EditorButton icon="right" :label="isYearsOpen ? 'Later years' : 'Month after'" @click="turn( 1 )" />

    </div>

    <!-- Years -->

    <div v-if="isYearsOpen" class="al-years">

      <button
        v-for="{ year, isOff } in years"
        :key="year"
        type="button"
        :disabled="isOff"
        :aria-pressed="year === month.getUTCFullYear()"
        @click="chooseYear( year )"
      >{{ year }}</button>

    </div>

    <!-- Days -->

    <div v-else class="al-days">

      <span v-for="name in WEEK" :key="name" aria-hidden="true">{{ name }}</span>

      <button
        v-for="( item, index ) in days"
        :key="item.value"
        type="button"
        :style="index ? undefined : { gridColumnStart: offset }"
        :disabled="item.isOff"
        :aria-label="item.name"
        :aria-pressed="item.value === day"
        @click="day = item.value"
      >{{ item.number }}</button>

    </div>

  </div>

</template>

<style scoped>

.alchemy-calendar {
  --al-cell: 34px;
  width: calc(7 * var(--al-cell));
}

.al-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}

.al-title {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: 32px;
  min-height: 0;
  margin: 0;
  padding: 0 6px 0 10px;
  border: 0;
  border-radius: 8px;
  background: none;
  box-shadow: none;
  color: var(--al-ink);
  font: 600 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
  cursor: pointer;
}

.al-title:hover {
  background: var(--al-hover);
}

.al-title:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 1px;
}

.al-title .alchemy-icon {
  transition: transform 0.2s;
}

.al-title[aria-expanded='true'] .alchemy-icon {
  transform: rotate(180deg);
}

/* As high as a month of five weeks, so the calendar hardly moves */

.al-years {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  grid-auto-rows: calc((24px + 5 * var(--al-cell)) / 5);
}

.al-days {
  display: grid;
  grid-template-columns: repeat(7, var(--al-cell));
  grid-template-rows: 24px;
  grid-auto-rows: var(--al-cell);
}

.al-days span {
  height: 24px;
  color: var(--al-mute);
  font-size: 12px;
  text-align: center;
}

.al-days button,
.al-years button {
  width: 100%;
  min-width: 0;
  height: 100%;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 9px;
  background: none;
  box-shadow: none;
  color: var(--al-ink);
  font: 400 var(--al-text)/20px system-ui, sans-serif;
  cursor: pointer;
}

.al-days button:hover:not(:disabled),
.al-years button:hover:not(:disabled) {
  background: var(--al-hover);
}

.al-days button[aria-pressed='true'],
.al-years button[aria-pressed='true'] {
  background: #6d5ae6;
  color: #fff;
}

.al-days button:focus-visible,
.al-years button:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 1px;
}

.al-days button:disabled,
.al-years button:disabled {
  opacity: 0.35;
  cursor: default;
}

@media (max-width: 640px) {

  .alchemy-calendar {
    --al-cell: 44px;
  }

}

@media (prefers-reduced-motion: reduce) {

  .al-title .alchemy-icon {
    transition: none;
  }

}

@media (max-width: 350px) {

  .alchemy-calendar {
    --al-cell: 38px;
  }

}

</style>
