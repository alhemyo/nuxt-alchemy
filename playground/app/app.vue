<script setup lang="ts">

const { t, locale, locales } = useI18n()

const localePath       = useLocalePath()
const switchLocalePath = useSwitchLocalePath()

useHead({ htmlAttrs: { lang: locale } })

</script>

<template>

  <nav class="languages" :aria-label="t( 'menu' )">

    <NuxtLink :to="localePath( '/' )">{{ t( 'home' ) }}</NuxtLink>

    <NuxtLink :to="localePath( '/story' )">{{ t( 'story' ) }}</NuxtLink>

    <NuxtLink :to="localePath( '/news' )">{{ t( 'news' ) }}</NuxtLink>

    <NuxtLink :to="localePath( '/order' )">{{ t( 'order' ) }}</NuxtLink>

    <NuxtLink v-for="{ code, name } in locales" :key="code" :to="switchLocalePath( code )">{{ name }}</NuxtLink>

  </nav>

  <NuxtPage />

</template>
