<script setup lang="ts">

// Not a page for editors, so it has no bar. It still uses the values of the site.

const { t } = useI18n()

const { data: order } = await useFetch( '/api/order' )

</script>

<template>

  <main class="page">

    <h1>{{ t( 'order' ) }}</h1>

    <p v-if="order" id="order">{{ t( 'orderTotal', { count: order.count, total: order.total }) }}</p>

  </main>

</template>
