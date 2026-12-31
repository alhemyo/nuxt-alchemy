<script setup lang="ts">

const { Editable, EditableContent } = await useAlchemyPage( 'story' )

</script>

<template>

  <main class="page">

    <Editable as="h1" field="title" />

    <EditableContent class="text" />

  </main>

</template>
