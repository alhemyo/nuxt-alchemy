<script setup lang="ts">

const props = defineProps<{
  /** The most articles to show. Without it, all are there, and editors can add one. */
  limit?: number
}>()

const { locale } = useI18n()

const localePath     = useLocalePath()
const { data: news } = await useEditableDocuments( 'news', { order: { date: 'desc' }, limit: () => props.limit })

</script>

<template>

  <EditablePages
    v-slot="{ item }"
    class="grid"
    :items="news"
    item-as="article"
    :can-add="!limit"
    collection="news"
  >

    <Editable v-slot="{ value }" as="p" class="date" :doc="item" field="date">{{ formatDay( value, locale ) }}</Editable>

    <h3><NuxtLink :to="localePath( item.path )">{{ item.title }}</NuxtLink></h3>

    <Editable as="p" :doc="item" field="summary" />

  </EditablePages>

</template>
