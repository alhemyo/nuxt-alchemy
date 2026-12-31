<script setup lang="ts">

import { SIGN, WORD, WORD_BOX } from '../../../../src/runtime/shared/logo'

defineProps<{
  title?:       string
  headline?:    string
  description?: string
}>()

</script>

<template>

  <div class="flex h-full w-full flex-col justify-between bg-[#14121c] p-[72px]" style="font-family: Figtree">

    <div class="flex items-center gap-[14px] text-[#f1eff8]">

      <svg
        width="56"
        height="56"
        fill="none"
        stroke="#f1eff8"
        viewBox="0 0 48 48"
        stroke-width="3.2"
        stroke-linecap="round"
        stroke-linejoin="round"
      ><path :d="SIGN" /></svg>

      <svg width="164" height="42" fill="#f1eff8" :viewBox="WORD_BOX"><path :d="WORD" /></svg>

    </div>

    <div class="flex flex-col">

      <p v-if="headline" class="m-0 mb-[16px] text-[28px] text-[#b3a7ff]">{{ headline }}</p>

      <h1 class="m-0 max-w-[960px] text-[72px] leading-[1.06] font-semibold text-[#f1eff8]">{{ title?.slice( 0, 60 ) }}</h1>

      <p v-if="description" class="m-0 mt-[24px] max-w-[900px] text-[30px] leading-[1.4] text-[#b7b2c9]">{{ description.slice( 0, 160 ) }}</p>

    </div>

  </div>

</template>
