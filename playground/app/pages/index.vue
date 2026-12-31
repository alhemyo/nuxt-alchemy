<script setup lang="ts">

const { t } = useI18n()

const site = await useAlchemySettings( 'site' )

const { page, Editable, EditableList, EditableImage } = await useAlchemyPage( 'home' )

const total    = computed(() => site.value.coursePrice * site.value.seats )
const daysLeft = computed(() => getDaysUntil( site.value.courseStart ))

useSeoMeta({ title: () => page.value?.hero.title, description: () => page.value?.hero.lead })

// Not every browser knows the names of the months in every language, so the site brings its own

function formatDay( day: string ) {

  const [ year, month, date ] = day.split( '-' ).map( Number )

  return `${date} ${t( `months.${month! - 1}` )} ${year}`

}

/** A time that is meant as it was written. */

function formatLocal( moment: string ) {

  return t( 'moment', { time: moment.slice( 11, 16 ), day: formatDay( moment.slice( 0, 10 )) })

}

function formatMoment( moment: string ) {

  // Swedish writes a day and a time as 2027-02-18 18:30

  const [ day, time ] = new Date( moment ).toLocaleString( 'sv-SE', { dateStyle: 'short', timeStyle: 'short', timeZone: site.value.timeZone ?? 'UTC' }).split( ' ' )

  return t( 'moment', { time, day: formatDay( day! ) })

}

</script>

<template>

  <main>

    <!-- Hero -->

    <section class="hero">

      <Editable as="p" class="eyebrow" field="hero.eyebrow" />

      <Editable as="h1" field="hero.title" />

      <Editable as="p" class="lead" field="hero.lead" />

      <EditableImage class="photo" field="hero.photo" alt-field="hero.photoAlt" />

    </section>

    <!-- Opening hours -->

    <section class="visit">

      <Editable as="h2" field="visit.title" />

      <Editable as="p" field="visit.hours" />

    </section>

    <!-- Shared values and what is calculated from them -->

    <section class="course">

      <h2>{{ t( 'course' ) }}</h2>

      <p>{{ t( 'starts', { day: formatDay( site.courseStart ) }) }}</p>

      <!-- Depends on today, so it is calculated in the browser and never cached -->

      <ClientOnly><p id="days-left">{{ t( 'days', { count: daysLeft }) }}</p></ClientOnly>

      <p>{{ t( 'seats', { count: site.seats }) }}</p>

      <p id="total">{{ t( 'total', { total }) }}</p>

      <p>{{ site.isBooking ? t( 'online' ) : t( 'phone' ) }}</p>

      <p>{{ t( 'season', { season: t( `seasons.${site.season}` ) }) }}</p>

      <p>{{ t( 'openEvening', { moment: formatMoment( site.openEvening ) }) }}</p>

      <p v-if="site.market">{{ t( 'market', { moment: formatLocal( site.market ) }) }}</p>

      <p v-if="site.bookUntil">{{ t( 'bookUntil', { day: formatDay( site.bookUntil ) }) }}</p>

      <Editable
        as="p"
        class="notice"
       
        field="notice"
        link-field="noticeLink"
      />

      <p v-if="page?.noticeLink"><NuxtLink :to="page.noticeLink">{{ t( 'more' ) }}</NuxtLink></p>

      <Editable v-slot="{ value }" as="p" field="prices"><NuxtLink :to="value" target="_blank">{{ t( 'prices' ) }}</NuxtLink></Editable>

      <p v-if="site.discount">{{ t( 'discount', { percent: site.discount }) }}</p>

      <EditableList
        v-slot="{ item }"
        as="ul"
        class="topics"
       
        field="topics"
        item-as="li"
      >
        <Editable as="span" :doc="item" field="name" />
      </EditableList>

    </section>

    <!-- Questions -->

    <section class="faq">

      <h2>{{ t( 'questions' ) }}</h2>

      <EditableList
        v-slot="{ item }"
        class="questions"
       
        field="faq"
      >

        <Editable as="h3" :doc="item" field="question" />

        <Editable as="div" :doc="item" field="answer" />

        <Editable v-slot="{ value }" as="small" :doc="item" field="updated">{{ t( 'checked', { day: formatDay( value ) }) }}</Editable>

      </EditableList>

    </section>

  </main>

</template>
