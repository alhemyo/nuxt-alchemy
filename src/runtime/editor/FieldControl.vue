<script setup lang="ts">

import { useId, computed } from 'vue'
import { isText } from '../shared/definitions'
import { timeZone, describeTimeZone } from './time-zone'
import { describeValue, getOptionLabel } from './values'

import LinkInput from './LinkInput.vue'
import OptionList from './OptionList.vue'
import FileControl from './FileControl.vue'
import GrowingInput from './GrowingInput.vue'
import ImageControl from './ImageControl.vue'
import ToggleSwitch from './ToggleSwitch.vue'
import TimeZoneInput from './TimeZoneInput.vue'
import CalendarPicker from './CalendarPicker.vue'
import RichTextEditor from './RichTextEditor.vue'

import type { Input } from './inputs'
import type { FieldKind, FieldValue, BlockContent, FieldDefinition } from '../types'

const INPUT_TYPES: Partial<Record<FieldKind, string>> = { date: 'date', datetime: 'datetime-local' }

// Without a default, Vue would turn a missing value into "off"

const props = withDefaults( defineProps<{
  problem?:    string
  /** Value in the main language, which the page shows while this one is empty. */
  original?:   FieldValue
  definition:  FieldDefinition
  isOptional?: boolean
  /** In a popover on the page, dates and choices are there to click on. */
  isOnPage?:   boolean
  /** What is used while the field is empty. */
  suggestion?: string
}>(), { problem: undefined, original: undefined, suggestion: undefined })

const emit = defineEmits<{
  /** The value is complete, not something half typed. */
  commit: []
}>()

const input = defineModel<Input>({ required: true })
const id    = useId()

const empty: BlockContent = { type: 'doc' }

/** Some controls have several buttons, so no single one the label could belong to. */

const hasButtons = computed(() => [ 'file', 'image', 'switch', 'markdown' ].includes( props.definition.kind ))

/** Choices and calendars on the page say what they are about by where they are. */

const isBare = computed(() => props.isOnPage && [ 'date', 'file', 'link', 'select', 'datetime' ].includes( props.definition.kind ))

const hint = computed(() => {

  if ( props.suggestion )
    return props.suggestion

  return isText( props.definition ) && props.original !== undefined ? describeValue( props.definition, props.original ) : undefined

})

const options = computed(() => ( props.definition.options ?? []).map( value => ({ value, name: getOptionLabel( props.definition, value ) })))

/** Anything that is chosen, not typed, is complete at once. */

function choose( value: Input ) {

  input.value = value
  emit( 'commit' )

}

function chooseDay( day: string ) {

  const time = String( input.value ?? '' ).slice( 11 ) || '12:00'

  choose( props.definition.kind === 'date' ? day : `${day}T${time}` )

}

function chooseTime( event: Event ) {

  const time = ( event.target as HTMLInputElement ).value
  const day  = String( input.value ?? '' ).slice( 0, 10 )

  if ( time && day )
    choose( `${day}T${time}` )

}

</script>

<template>

  <div class="alchemy-control" :class="{ 'al-is-row': definition.kind === 'switch' }">

    <component
      :is="hasButtons || isOnPage ? 'span' : 'label'"
      class="al-label"
      :class="{ 'alchemy-hidden': isBare }"
      :for="hasButtons || isOnPage ? undefined : id"
    >{{ definition.label }}<template v-if="isOptional">, if you like</template></component>

    <!-- Control -->

    <OptionList
      v-if="definition.kind === 'select' && isOnPage"
      :label="definition.label"
      :options="options"
      :model-value="String( input ?? '' )"
      @update:model-value="choose"
    />

    <select
      v-else-if="definition.kind === 'select'"
      :id="id"
      class="alchemy-field"
      :value="input"
      @change="event => choose(( event.target as HTMLSelectElement ).value )"
    >

      <option v-if="input === '' || definition.canRemove" value="" :disabled="!definition.canRemove">{{ definition.canRemove ? 'None' : 'Choose…' }}</option>

      <option v-for="{ name, value } in options" :key="value" :value="value">{{ name }}</option>

    </select>

    <ToggleSwitch
      v-else-if="definition.kind === 'switch'"
      :label="definition.label"
      :model-value="Boolean( input )"
      @update:model-value="choose"
    />

    <RichTextEditor
      v-else-if="definition.kind === 'markdown'"
      is-inline
      is-simple
      class="alchemy-rich-text-box"
      :label="definition.label"
      :content="empty"
      :is-invalid="Boolean( problem )"
      @change="content => input = content"
    />

    <ImageControl
      v-else-if="definition.kind === 'image'"
      :label="definition.label"
      :can-remove="definition.canRemove"
      :suggestion="suggestion"
      :model-value="String( input ?? '' )"
      :is-for-sharing="definition.isForSharing"
      @update:model-value="choose"
    />

    <FileControl
      v-else-if="definition.kind === 'file'"
      :label="definition.label"
      :original="original as string | undefined"
      :is-on-page="isOnPage"
      :can-remove="definition.canRemove"
      :model-value="String( input ?? '' )"
      @update:model-value="choose"
    />

    <LinkInput
      v-else-if="definition.kind === 'link'"
      :id="id"
      v-model="input as string"
      :label="definition.label"
      :is-chip="isOnPage"
      :is-invalid="Boolean( problem )"
      @choose="emit( 'commit' )"
    />

    <TimeZoneInput
      v-else-if="definition.kind === 'timezone'"
      :id="id"
      v-model="input as string"
      :label="definition.label"
      :is-invalid="Boolean( problem )"
      @choose="emit( 'commit' )"
    />

    <template v-else-if="[ 'date', 'datetime' ].includes( definition.kind ) && isOnPage">

      <CalendarPicker
        :label="definition.label"
        :min="definition.min === undefined ? undefined : String( definition.min )"
        :max="definition.max === undefined ? undefined : String( definition.max )"
        :model-value="String( input ?? '' ).slice( 0, 10 )"
        @update:model-value="chooseDay"
      />

      <input
        v-if="definition.kind === 'datetime'"
        type="time"
        class="alchemy-field"
        aria-label="Time"
        :value="String( input ?? '' ).slice( 11 )"
        @change="chooseTime"
      >

    </template>

    <input
      v-else-if="definition.kind === 'number'"
      :id="id"
      v-model.number="input"
      type="number"
      class="alchemy-field"
      :min="definition.min"
      :max="definition.max"
      :step="definition.step ?? 'any'"
      :aria-label="definition.label"
      :aria-invalid="Boolean( problem )"
    >

    <input
      v-else-if="INPUT_TYPES[definition.kind]"
      :id="id"
      class="alchemy-field"
      :min="definition.min"
      :max="definition.max"
      :type="INPUT_TYPES[definition.kind]"
      :value="input"
      :aria-invalid="Boolean( problem )"
      @input="event => input = ( event.target as HTMLInputElement ).value"
    >

    <GrowingInput
      v-else
      :id="id"
      v-model="input as string"
      :label="definition.label"
      :is-long="definition.kind === 'textarea'"
      :is-invalid="Boolean( problem )"
      :placeholder="hint"
      @finish="emit( 'commit' )"
    />

    <!-- Explanation -->

    <p v-if="problem" class="al-problem" role="alert">{{ problem }}</p>

    <p v-else-if="definition.help && !isBare">{{ definition.help }}</p>

    <p v-if="definition.kind === 'datetime' && !definition.isAsWritten">Time in {{ describeTimeZone( timeZone ).name }}</p>

    <p v-if="original !== undefined && !isText( definition ) && !isBare">Same as the main language</p>

  </div>

</template>

<style scoped>

.alchemy-control {
  display: grid;
  gap: 3px;
  min-width: 0;
}

.al-is-row {
  grid-template-columns: 1fr auto;
  align-items: center;
}

.al-is-row p {
  grid-column: 1 / -1;
}

.al-label {
  display: block;
  margin: 0;
  padding: 0;
  color: var(--al-ink);
  font: 500 12px/16px system-ui, sans-serif;
}

.al-is-row .al-label {
  font: 400 var(--al-text)/20px system-ui, sans-serif;
}

/* Quieter than the label, so both can't be mixed up */

p {
  margin: 0;
  color: var(--al-help);
  font: 400 11px/15px system-ui, sans-serif;
}

p.al-problem {
  color: var(--al-red);
}

/* Under something without a space of its own */

.alchemy-link.al-is-chip ~ p {
  max-width: 240px;
  padding: 0 12px 8px;
}

.alchemy-calendar + .alchemy-field {
  margin-top: 8px;
}

</style>
