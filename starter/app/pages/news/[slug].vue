<script setup lang="ts">

const route = useRoute()

const { locale } = useI18n()

const { lang, page, Editable, EditableContent } = await useAlchemyPage( 'news', { path: () => `/news/${route.params.slug}` })

if ( !page.value )
  throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })

useSeoMeta({ description: () => page.value?.summary })

</script>

<template>

  <main :lang="lang">

    <article class="article">

      <Editable v-slot="{ value }" as="p" class="date" field="date">{{ formatDay( value, locale ) }}</Editable>

      <Editable as="h1" field="title" />

      <Editable as="p" class="lead" field="summary" />

      <EditableContent class="text" />

    </article>

  </main>

</template>
