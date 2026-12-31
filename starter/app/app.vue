<script setup lang="ts">

const { t, locale, locales } = useI18n()

const localePath       = useLocalePath()
const switchLocalePath = useSwitchLocalePath()

// Edited under "Whole site", and only read here

const site    = await useAlchemySettings( 'site' )
const contact = await useAlchemySettings( 'contact' )

useHead({
  htmlAttrs:     { lang: locale },
  titleTemplate: title => title && title !== site.value.name ? `${title} · ${site.value.name}` : site.value.name
})

</script>

<template>

  <!-- Header -->

  <header class="header">

    <NuxtLink class="name" :to="localePath( '/' )">{{ site.name }}</NuxtLink>

    <nav class="links" :aria-label="t( 'menu' )">

      <NuxtLink :to="localePath( '/news' )">{{ t( 'news' ) }}</NuxtLink>

      <NuxtLink
        v-for="item in locales.filter( item => item.code !== locale )"
        :key="item.code"
        :lang="item.code"
        :to="switchLocalePath( item.code )"
      >
        {{ item.name }}
      </NuxtLink>

    </nav>

  </header>

  <NuxtPage />

  <!-- Footer -->

  <footer class="footer">

    <address class="lines">{{ contact.address }}</address>

    <p class="lines">{{ contact.hours }}</p>

    <p>
      <a :href="`mailto:${site.email}`">{{ site.email }}</a><br>
      {{ site.phone }}
    </p>

  </footer>

</template>
