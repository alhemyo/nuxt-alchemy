<script setup lang="ts">

const groups = [
  {
    title: 'Get started',
    links: [
      { to: '/docs/start/installation', label: 'Installation' },
      { to: '/docs/start/first-page',   label: 'Your first page' },
      { to: '/docs/build/fields',       label: 'Fields' }
    ]
  },
  {
    title: 'Go online',
    links: [
      { to: '/docs/publish/publishing', label: 'Connect GitHub' },
      { to: '/docs/publish/signing-in', label: 'Invite your editors' },
      { to: '/docs/publish/going-live', label: 'Deploy' }
    ]
  },
  {
    title: 'Look something up',
    links: [
      { to: '/docs/editors/first-steps',           label: 'Guide for editors' },
      { to: '/docs/reference/configuration',       label: 'Configuration' },
      { to: '/docs/reference/when-something-is-off', label: 'When something is off' }
    ]
  }
]

</script>

<template>

  <footer class="mt-auto border-t border-default">

    <UContainer class="grid gap-10 py-12 sm:grid-cols-3 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]">

      <NuxtLink to="/" aria-label="Alchemy" class="self-start justify-self-start sm:col-span-3 lg:col-span-1"><AppHeaderLogo /></NuxtLink>

      <nav v-for="group in groups" :key="group.title" :aria-label="group.title">

        <h2 class="text-sm font-medium text-highlighted">{{ group.title }}</h2>

        <ul class="mt-3 grid gap-2 text-sm">

          <li v-for="link in group.links" :key="link.to">
            <NuxtLink :to="link.to" class="text-muted hover:text-highlighted">{{ link.label }}</NuxtLink>
          </li>

        </ul>

      </nav>

    </UContainer>

  </footer>

</template>
