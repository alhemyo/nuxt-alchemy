<script setup lang="ts">

const { t, locale } = useI18n()

const localePath = useLocalePath()

const { lang, page, Editable, EditableList, EditableImage } = await useAlchemyPage( 'home' )

const site = await useAlchemySettings( 'site' )

// Written the way each language does it. "€45" or "45 €".

const price = computed(() => site.value.price.toLocaleString( locale.value, {
  style:                 'currency',
  currency:              'EUR',
  minimumFractionDigits: Number.isInteger( site.value.price ) ? 0 : 2
}))

// Editors can write their own under "This page"

useSeoMeta({ title: () => page.value?.hero.title, description: () => page.value?.hero.lead })

</script>

<template>

  <main :lang="lang">

    <!-- Hero -->

    <section class="hero">

      <Editable as="h1" field="hero.title" />

      <Editable as="p" class="lead" field="hero.lead" />

      <!-- With the link around it, editors change its text and where it leads in one place -->

      <NuxtLink class="button" :to="getLink( page?.hero.buttonLink, localePath )">
        <Editable field="hero.button" link-field="hero.buttonLink" />
      </NuxtLink>

      <EditableImage class="photo" field="hero.photo" alt-field="hero.photoAlt" />

    </section>

    <!-- Workshops -->

    <section class="section">

      <Editable as="h2" field="workshops.title" />

      <p>{{ t( site.isOpen ? 'price' : 'closed', { price }) }}</p>

      <EditableList v-slot="{ item }" class="grid" field="workshops.items">

        <Editable as="h3" :doc="item" field="name" />

        <Editable as="div" :doc="item" field="text" />

      </EditableList>

    </section>

    <!-- Latest news -->

    <section class="section">

      <h2>{{ t( 'latest' ) }}</h2>

      <NewsList :limit="2" />

    </section>

  </main>

</template>
