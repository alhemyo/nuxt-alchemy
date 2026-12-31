<script setup lang="ts">

const route = useRoute()

const { lang, page: article, Editable, EditableContent } = await useAlchemyPage( 'news', { path: () => `/news/${route.params.slug}` })

if ( !article.value )
  throw createError({ statusCode: 404, statusMessage: 'Page not found', fatal: true })

</script>

<template>

  <main :lang="lang" class="page">

    <Editable as="p" class="eyebrow" field="date" />

    <Editable as="h1" field="title" />

    <Editable as="p" class="lead" field="summary" />

    <EditableContent class="text" />

  </main>

</template>
