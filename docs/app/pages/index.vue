<script setup lang="ts">

const { page, Editable, EditableList } = await useAlchemyPage( 'home' )

useSeo({ type: 'website', title: page.value?.title ?? '', description: page.value?.lead ?? '' })

// Narrower than the documentation, which has a menu on both sides. The header and the footer follow.

useHead({ style: [ 'html:root { --ui-container: 74rem }' ] })

// The picture that apps show with a shared link

defineOgImage( 'Landing', { title: page.value?.title, description: page.value?.lead })

// The commit from the video. Not a field, as Alchemy decides how it looks.

const changes = [
  { sign: ' ', text: 'hero:' },
  { sign: '-', text: '  title: Make something with your hands' },
  { sign: '+', text: '  title: Make your first bowl' }
]

const COMMAND = 'npx nuxt-alchemy new my-site'

</script>

<template>

  <UContainer v-if="page">

    <!-- What it is, and what it looks like -->

    <header class="grid items-end gap-x-12 gap-y-6 pt-12 pb-10 sm:pt-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">

      <Editable as="h1" field="title" class="text-5xl leading-[1.04] font-semibold tracking-tight text-balance text-highlighted sm:text-6xl" />

      <div class="grid justify-items-start gap-5">

        <Editable as="p" field="lead" class="text-lg text-pretty text-muted" />

        <div class="flex flex-wrap items-center gap-3">

          <UButton to="/docs/start/introduction" size="lg"><Editable field="start" /></UButton>

          <LandingCopyCommand :command="COMMAND" />

        </div>

      </div>

    </header>

    <LandingEditingVideo />

    <!-- For developers -->

    <section class="pt-24 sm:pt-32">

      <Editable as="h2" field="build.title" class="text-3xl font-semibold tracking-tight text-balance text-highlighted sm:text-4xl" />

      <Editable as="p" field="build.text" class="mt-4 max-w-2xl text-lg text-pretty text-muted" />

      <LandingFieldKinds class="mt-10" />

    </section>

    <!-- What is left of a change -->

    <section class="grid items-center gap-x-16 gap-y-8 pt-24 sm:pt-32 lg:grid-cols-2">

      <div>

        <Editable as="h2" field="git.title" class="text-3xl font-semibold tracking-tight text-balance text-highlighted sm:text-4xl" />

        <Editable as="p" field="git.text" class="mt-4 text-lg text-pretty text-muted" />

      </div>

      <figure class="min-w-0 overflow-hidden rounded-lg border border-default bg-muted">

        <figcaption class="px-5 pt-4 pb-4">

          <strong class="font-medium text-highlighted">content: New heading and photo</strong>

          <span class="mt-0.5 block text-sm text-muted">Published by Ana Berg</span>

        </figcaption>

        <pre class="overflow-x-auto border-t border-default py-3 font-mono text-sm/7"><code><span
          v-for="change in changes"
          :key="change.text"
          class="block px-5 whitespace-pre-wrap"
          :class="{ 'bg-error/10 text-error': change.sign === '-', 'bg-success/10 text-success': change.sign === '+' }"
        >{{ change.sign }} {{ change.text }}</span></code></pre>

      </figure>

    </section>

    <!-- Good to know -->

    <EditableList v-slot="{ item }" field="points" as="ul" item-as="li" class="grid gap-x-12 gap-y-10 pt-24 sm:grid-cols-2 sm:pt-32 lg:grid-cols-3">

      <Editable as="h3" :doc="item" field="title" class="text-lg font-medium text-highlighted" />

      <Editable as="p" :doc="item" field="text" class="mt-1.5 text-pretty text-muted" />

    </EditableList>

    <!-- Where to begin -->

    <section class="my-24 grid justify-items-start gap-6 rounded-lg bg-elevated px-6 py-10 sm:my-32 sm:px-12 sm:py-14">

      <Editable as="h2" field="end.title" class="text-3xl font-semibold tracking-tight text-balance text-highlighted sm:text-4xl" />

      <Editable as="p" field="end.text" class="max-w-xl text-lg text-pretty text-muted" />

      <div class="flex flex-wrap gap-3">

        <UButton to="/docs/start/installation" size="lg" label="Installation" />

        <UButton to="/docs/editors/first-steps" size="lg" color="neutral" variant="outline" label="Guide for editors" />

      </div>

    </section>

  </UContainer>

</template>
