<script setup lang="ts">

import { SIGN, WORD, WORD_BOX } from '../../../../src/runtime/shared/logo'

</script>

<template>

  <span class="flex items-center gap-1.5 text-highlighted" role="img" aria-label="Alchemy">

    <svg
      class="size-6"
      fill="none"
      stroke="currentColor"
      viewBox="0 0 48 48"
      stroke-width="3.2"
      stroke-linecap="round"
      stroke-linejoin="round"
    ><path :d="SIGN" /></svg>

    <svg class="h-[18px] w-[70px]" fill="currentColor" :viewBox="WORD_BOX"><path :d="WORD" /></svg>

  </span>

</template>
