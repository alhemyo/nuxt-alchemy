<script setup lang="ts">

import { useRafFn } from '@vueuse/core'

// ---- [ THE PARTS OF THE VIDEO ]

/** In seconds. They belong to this recording, so they aren't content. */

const PARTS = [
  { start: 0,    title: 'Open the bar',  text: 'It waits at the right edge, and only for people who are signed in.' },
  { start: 2.7,  title: 'Change a text', text: 'Click it and type. It saves by itself, and one click undoes it.' },
  { start: 7,    title: 'Pick a photo',  text: 'Choose one from the site, or upload one from a phone.' },
  { start: 15.2, title: 'Publish',       text: 'Look over what changed, say why, and it is on the site.' }
]

const LENGTH = 26.33

const time      = ref( 0 )
const video     = useTemplateRef<HTMLVideoElement>( 'video' )
const isPlaying = ref( false )

const current = computed(() => PARTS.findLastIndex( part => time.value >= part.start - 0.05 ))

/** How much of a part was shown, from 0 to 1. */

function getProgress( index: number ) {

  const { start } = PARTS[index]!
  const end       = PARTS[index + 1]?.start ?? LENGTH

  return Math.min( 1, Math.max( 0, ( time.value - start ) / ( end - start )))

}

// ---- [ LOADING ]

let loading: Promise<void> | undefined

/**
 * Gets the whole video before it plays. Not every server can send a part of a file, and without that Safari
 * plays nothing, and no browser can jump to another part.
 */

function load() {

  return loading ??= getVideo().catch(() => { loading = undefined })

}

async function getVideo() {

  const file    = await $fetch<Blob>( '/video/editing.mp4', { responseType: 'blob' })
  const element = video.value

  if ( !element )
    return

  address     = URL.createObjectURL( file )
  element.src = address

  await new Promise( done => element.addEventListener( 'loadedmetadata', done, { once: true }))

}

let address = ''

onBeforeUnmount(() => URL.revokeObjectURL( address ))

// ---- [ PLAYING ]

/** A browser can refuse to start by itself. The button is there for that. */

async function play() {

  await load()
  await video.value?.play().catch(() => undefined )

}

function toggle() {

  if ( isPlaying.value )
    video.value?.pause()
  else
    play()

}

async function show( start: number ) {

  await load()

  if ( !video.value )
    return

  video.value.currentTime = start
  time.value              = start
  await play()

}

// The time of a video only changes a few times a second, which would make the lines stutter

const { pause, resume } = useRafFn(() => time.value = video.value?.currentTime ?? 0, { immediate: false })

watch( isPlaying, isRunning => isRunning ? resume() : pause())

// It plays while someone can see it, unless they stopped it or prefer less movement

let wasStopped = false

function handleToggle() {

  wasStopped = isPlaying.value
  toggle()

}

onMounted(() => {

  if ( matchMedia( '(prefers-reduced-motion: reduce)' ).matches )
    return

  let isSeen = false

  const observer = new IntersectionObserver( async ([ entry ]) => {

    isSeen = Boolean( entry?.isIntersecting )

    if ( isSeen && !wasStopped )
      await play()

    // It can be out of sight again once it is there

    if ( !isSeen )
      video.value?.pause()

  }, { threshold: 0.35 })

  observer.observe( video.value! )
  onBeforeUnmount(() => observer.disconnect())

})

</script>

<template>

  <div>

    <div class="relative overflow-hidden rounded-lg border border-default bg-[#fbfaf7]">

      <video
        ref="video"
        loop
        muted
        playsinline
        width="1600"
        height="1000"
        class="block h-auto w-full"
        poster="/video/editing.webp"
        aria-label="Someone opens the bar on a pottery studio's site, changes the heading and the photo, and publishes both"
        @play="isPlaying = true"
        @pause="isPlaying = false"
        @click="handleToggle"
      />

      <button
        type="button"
        class="absolute bottom-3 left-3 flex size-9 cursor-pointer items-center justify-center rounded-full bg-[#1c1a27]/80 text-white hover:bg-[#1c1a27] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        :aria-label="isPlaying ? 'Pause the video' : 'Play the video'"
        @click="handleToggle"
      >
        <UIcon :name="isPlaying ? 'i-lucide-pause' : 'i-lucide-play'" class="size-4" />
      </button>

    </div>

    <!-- Each part leads to its place in the video -->

    <ol class="mt-6 grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">

      <li v-for="( part, index ) in PARTS" :key="part.title">

        <button
          type="button"
          class="group w-full cursor-pointer text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
          :aria-current="current === index ? 'step' : undefined"
          @click="show( part.start )"
        >

          <span class="block h-0.5 overflow-hidden rounded-full bg-accented">
            <span class="block h-full origin-left bg-primary" :style="{ transform: `scaleX(${getProgress( index )})` }" />
          </span>

          <span class="mt-3 block font-medium group-hover:text-primary" :class="current === index ? 'text-primary' : 'text-highlighted'">{{ part.title }}</span>

          <span class="mt-1 block text-sm text-muted">{{ part.text }}</span>

        </button>

      </li>

    </ol>

  </div>

</template>
