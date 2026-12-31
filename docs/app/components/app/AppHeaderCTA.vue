<script setup lang="ts">

// The pages themselves have the whole menu on their left

const route = useRoute()

const links = [
  { to: '/docs/start/introduction', label: 'Documentation' },
  { to: '/docs/editors/first-steps', label: 'For editors' }
]

</script>

<template>

  <nav v-if="route.path === '/'" class="hidden items-center gap-1 md:flex" aria-label="Main">

    <UButton
      v-for="link in links"
      :key="link.to"
      :to="link.to"
      color="neutral"
      variant="ghost"
      :label="link.label"
    />

  </nav>

</template>
