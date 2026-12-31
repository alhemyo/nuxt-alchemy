<script setup lang="ts">

import { useClipboard } from '@vueuse/core'

const { command } = defineProps<{ command: string }>()

const { copy, copied } = useClipboard({ legacy: true })

</script>

<template>

  <button
    type="button"
    class="group flex max-w-full cursor-pointer items-center gap-3 rounded-md bg-elevated px-3.5 py-2 text-left font-mono text-sm text-highlighted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    :aria-label="`Copy: ${command}`"
    @click="copy( command )"
  >

    <span class="min-w-0 break-words">{{ command }}</span>

    <UIcon :name="copied ? 'i-lucide-check' : 'i-lucide-copy'" class="size-4 shrink-0 text-muted group-hover:text-highlighted" />

    <span class="sr-only" role="status">{{ copied ? 'Copied' : '' }}</span>

  </button>

</template>
