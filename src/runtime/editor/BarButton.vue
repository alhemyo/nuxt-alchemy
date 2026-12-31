<script setup lang="ts">

import EditorIcon from './EditorIcon.vue'

import type { IconName } from './icons'

/** One entry of the bar. Its words are a tooltip, and stay below the icon on a phone. */

withDefaults( defineProps<{
  href?:     string
  icon:      IconName
  label:     string
  count?:    number
  /** Shows a dot, for something that can wait. */
  hasDot?:   boolean
  isQuiet?:  boolean
  isActive?: boolean
  /** Without room beside the bar, there is no tooltip. */
  hasTip?:   boolean
}>(), { href: undefined, count: 0, hasTip: true })

</script>

<template>

  <component
    :is="href ? 'a' : 'button'"
    class="alchemy-bar-button"
    :class="{ 'is-quiet': isQuiet, 'is-active': isActive }"
    :href="href"
    :type="href ? undefined : 'button'"
    :aria-label="count ? `${label}, ${count}` : hasDot ? `${label}, something is left` : label"
  >

    <span class="icon">

      <EditorIcon :name="icon" :size="20" />

      <span v-if="count" class="count">{{ count }}</span>

      <span v-else-if="hasDot" class="dot" />

    </span>

    <span class="label" :class="{ 'is-hidden': !hasTip }" aria-hidden="true">{{ label }}</span>

  </component>

</template>

<style scoped>

.alchemy-bar-button {
  position: relative;
  display: grid;
  place-items: center;
  width: 36px;
  min-width: 0;
  height: 36px;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 9px;
  background: none;
  box-shadow: none;
  color: var(--al-ink);
  font: 500 13px/1.2 system-ui, sans-serif;
  letter-spacing: normal;
  text-decoration: none;
  text-transform: none;
  cursor: pointer;
}

.is-quiet {
  color: var(--al-mute);
}

.alchemy-bar-button:hover,
.is-active {
  background: var(--al-raised);
}

.alchemy-bar-button:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 2px;
}

.icon {
  position: relative;
  display: block;
}

.count {
  position: absolute;
  top: -7px;
  left: 11px;
  min-width: 16px;
  height: 16px;
  padding: 0 4px;
  border-radius: 8px;
  background: #6d5ae6;
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  text-align: center;
}

.dot {
  position: absolute;
  top: -3px;
  right: -4px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--al-todo);
  box-shadow: 0 0 0 2px var(--al-shade);
}

.label {
  position: absolute;
  top: 50%;
  right: calc(100% + 8px);
  padding: 6px 9px;
  border-radius: 7px;
  background: var(--al-tip);
  color: var(--al-tip-text);
  white-space: nowrap;
  opacity: 0;
  pointer-events: none;
  transform: translateY(-50%);
}

.alchemy-bar-button:hover .label,
.alchemy-bar-button:focus-visible .label {
  opacity: 1;
}

.label.is-hidden {
  display: none;
}

@media (max-width: 640px) {

  .alchemy-bar-button {
    width: 40px;
    height: 44px;
  }

}

/* After a tap, a finger would leave the tooltip open */

@media (hover: none) {

  .label {
    display: none;
  }

}

</style>
