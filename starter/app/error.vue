<script setup lang="ts">

import type { NuxtError } from '#app'

const { error } = defineProps<{ error: NuxtError }>()

const { t, locale } = useI18n()

const localePath = useLocalePath()

const message = computed(() => t( error.statusCode === 404 ? 'notFound' : 'problem' ))

useHead({ title: message, htmlAttrs: { lang: locale } })

</script>

<template>

  <main>

    <h1>{{ message }}</h1>

    <a :href="localePath( '/' )">{{ t( 'home' ) }}</a>

  </main>

</template>
