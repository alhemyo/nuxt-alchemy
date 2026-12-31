<script setup lang="ts">

import { watch, nextTick, onMounted, useTemplateRef } from 'vue'

/** A text that is as high as what is in it. */

const props = defineProps<{
  id?:          string
  label?:       string
  /** Whether Enter starts a new line. */
  isLong?:      boolean
  isInvalid?:   boolean
  placeholder?: string
}>()

const emit = defineEmits<{
  /** Enter in a text of one line. */
  finish: []
}>()

const text    = defineModel<string>({ required: true })
const element = useTemplateRef<HTMLTextAreaElement>( 'element' )

/** Most browsers do this on their own, in the stylesheet below. */

const isNative = CSS.supports( 'field-sizing', 'content' )

function resize() {

  if ( !element.value )
    return

  if ( isNative )
    return fitPlaceholder( element.value )

  element.value.style.height = 'auto'
  element.value.style.height = `${element.value.scrollHeight + element.value.offsetHeight - element.value.clientHeight}px`

}

/** Safari leaves the placeholder out, so it is measured as if it was written there. */

function fitPlaceholder( input: HTMLTextAreaElement ) {

  input.style.minHeight = ''

  if ( input.value || !props.placeholder )
    return

  input.value = props.placeholder

  const height = input.offsetHeight

  input.value           = ''
  input.style.minHeight = `${height}px`

}

watch([ text, () => props.placeholder ], async () => {

  await nextTick()
  resize()

})

onMounted( resize )

</script>

<template>

  <textarea
    :id="id"
    ref="element"
    v-model="text"
    rows="1"
    class="alchemy-field"
    :aria-label="label"
    :placeholder="placeholder"
    :aria-invalid="isInvalid"
    @keydown.enter="event => { if ( !isLong || event.metaKey || event.ctrlKey ) { event.preventDefault(); emit( 'finish' ) } }"
  />

</template>

<style>

/* Not scoped, as every kind of field looks like this */

.alchemy-ui .alchemy-field {
  display: block;
  box-sizing: border-box;
  width: 100%;
  min-width: 0;
  max-width: none;
  height: auto;
  min-height: 0;
  margin: 0;
  padding: 5px 8px;
  border: 1px solid var(--al-field);
  border-radius: 6px;
  background-color: var(--al-paper);
  box-shadow: none;
  color: var(--al-ink);
  font: 400 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
  text-transform: none;
}

.alchemy-ui textarea.alchemy-field {
  field-sizing: content;
  overflow: hidden;
  resize: none;
}

/* The browser's own arrow sits right at the edge */

.alchemy-ui select.alchemy-field {
  padding-right: 30px;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' fill='none' stroke='%238f8aa6' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m1 1 4 4 4-4'/%3E%3C/svg%3E");
  background-position: right 11px center;
  background-repeat: no-repeat;
  appearance: none;
}

/* An iPhone draws dates as buttons, wider and higher than a field, with the date in the middle */

@supports (-webkit-touch-callout: none) {

  .alchemy-ui input.alchemy-field:is([type='date'], [type='datetime-local'], [type='time']) {
    appearance: none;
  }

  .alchemy-ui .alchemy-field::-webkit-date-and-time-value {
    min-height: 20px;
    margin: 0;
    text-align: left;
  }

}

.alchemy-ui .alchemy-field::placeholder {
  color: var(--al-help);
  opacity: 1;
}

.alchemy-ui .alchemy-field:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 1px;
}

.alchemy-ui .alchemy-field[aria-invalid='true'] {
  border-color: var(--al-red);
}

@media (max-width: 640px) {

  .alchemy-ui .alchemy-field {
    padding: var(--al-pad);
    font-size: var(--al-input);
  }

}

</style>
