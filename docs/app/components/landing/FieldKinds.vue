<script setup lang="ts">

// What a developer writes, and what an editor gets for it. Not content, as both belong to this version.

const KINDS = [
  { name: 'text',     label: 'Text',      code: 'z.string().max( 60 )',                      text: 'Typed right where it stands, in the design of the site.' },
  { name: 'rich',     label: 'Rich text', code: 'z.string().meta({ editor: \'markdown\' })', text: 'Bold, italic, links and lists, in a small bar beside the text.' },
  { name: 'picture',  label: 'Pictures',  code: 'z.string().meta({ editor: \'image\' })',    text: 'All pictures of the site, with upload and cropping.' },
  { name: 'date',     label: 'Dates',     code: 'z.date()',                                  text: 'A calendar. The page writes the date in its own way.' },
  { name: 'list',     label: 'Lists',     code: 'z.array( z.object({ … }))',                 text: 'Add, remove and move what repeats, within the limits you set.' },
  { name: 'settings', label: 'Settings',  code: 'settings: [ \'site\' ]',                    text: 'A price or phone number has one place, and changes everywhere.' }
]

const id    = useId()
const name  = ref( KINDS[0]!.name )
const shown = computed(() => KINDS.find( kind => kind.name === name.value )!)

/** With the arrow keys, as in any row of tabs. */

function handleKey( event: KeyboardEvent ) {

  const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[event.key]

  if ( !step )
    return

  event.preventDefault()

  const index = KINDS.indexOf( shown.value )

  name.value = KINDS.at(( index + step ) % KINDS.length )!.name
  nextTick(() => document.getElementById( `${id}-${name.value}` )?.focus())

}

</script>

<template>

  <div class="grid gap-6 lg:grid-cols-[180px_minmax(0,1fr)] lg:gap-10">

    <div
      role="tablist"
      aria-label="Kinds of fields"
      class="flex flex-wrap gap-1 lg:flex-col"
      @keydown="handleKey"
    >

      <button
        v-for="kind in KINDS"
        :id="`${id}-${kind.name}`"
        :key="kind.name"
        type="button"
        role="tab"
        class="cursor-pointer rounded-md px-3 py-2 text-left font-medium focus-visible:outline-2 focus-visible:outline-primary"
        :class="kind === shown ? 'bg-elevated text-highlighted' : 'text-muted hover:text-highlighted'"
        :tabindex="kind === shown ? 0 : -1"
        :aria-controls="`${id}-panel`"
        :aria-selected="kind === shown"
        @click="name = kind.name"
      >{{ kind.label }}</button>

    </div>

    <div :id="`${id}-panel`" role="tabpanel" :aria-labelledby="`${id}-${shown.name}`" class="min-w-0">

      <div class="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">

        <code class="font-mono text-sm break-words text-primary">{{ shown.code }}</code>

        <p class="text-sm text-muted">{{ shown.text }}</p>

      </div>

      <!-- All of them are there, so changing between them doesn't flash -->

      <div class="mt-4 grid overflow-hidden rounded-lg border border-default bg-[#fbfaf7]">

        <img
          v-for="kind in KINDS"
          :key="kind.name"
          width="1280"
          height="800"
          loading="lazy"
          class="col-start-1 row-start-1 h-auto w-full"
          :class="{ invisible: kind !== shown }"
          :src="`/images/${kind.name}.webp`"
          :alt="`${kind.label} on a page while they are edited`"
        >

      </div>

    </div>

  </div>

</template>
