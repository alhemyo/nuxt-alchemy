<script setup lang="ts">

const { t } = useI18n()

// Nothing to edit on the page itself, only what search engines show

await useAlchemyPage( 'newsOverview' )

useSeoMeta({ title: () => t( 'news' ) })

</script>

<template>

  <main>

    <h1>{{ t( 'news' ) }}</h1>

    <NewsList class="section" />

  </main>

</template>
