<script setup lang="ts">

const { t } = useI18n()

const localePath = useLocalePath()

// Has nothing to edit on the page itself, only what search engines show

await useAlchemyPage( 'newsOverview' )

useSeoMeta({ title: () => t( 'news' ) })

const { data: news } = await useEditableDocuments( 'news', { order: { date: 'desc' } })

</script>

<template>

  <main class="page">

    <h1>{{ t( 'news' ) }}</h1>

    <EditablePages
      v-slot="{ item }"
      :items="news"
      item-as="article"
      collection="news"
      item-class="news"
    >

      <Editable as="p" class="eyebrow" :doc="item" field="date" />

      <h2><NuxtLink :to="localePath( `/news/${item.stem.split( '/' ).at( -1 )}` )">{{ item.title }}</NuxtLink></h2>

      <Editable as="p" :doc="item" field="summary" />

    </EditablePages>

  </main>

</template>
