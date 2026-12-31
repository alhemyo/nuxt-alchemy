<script setup lang="ts">

import { ref } from 'vue'
import { useList } from './lists'
import { nameSpot } from './spots'
import { provideLinkLocale } from './links'

import ItemTools from './ItemTools.vue'
import ChangeNote from './ChangeNote.vue'
import ItemFields from './ItemFields.vue'
import EditorIcon from './EditorIcon.vue'
import NewItemForm from './NewItemForm.vue'
import EditorButton from './EditorButton.vue'

import type { ListProps } from './lists'

const props = defineProps<ListProps>()

const emit = defineEmits<{
  saved: [ items: unknown[] ]
}>()

provideLinkLocale(() => props.reference.collection )

const isAdding = ref( false )
const openItem = ref<string>()

const {
  add,
  move,
  remove,
  getKey,
  isBusy,
  isFull,
  isFixed,
  getTitle,
  canRemove,
  originalText
} = useList(() => props, items => emit( 'saved', items ))

function toggleItem( index: number ) {

  const key = getKey( index )

  openItem.value = openItem.value === key ? undefined : key

}

</script>

<template>

  <div class="alchemy-list-form" role="group" v-bind="nameSpot( reference, definition.field )" :aria-label="definition.label">

    <span class="al-label">{{ definition.label }}</span>

    <ChangeNote :field="definition.field" :reference="reference" />

    <p v-if="definition.help">{{ definition.help }}</p>

    <p v-if="definition.canAdd && !isAdding && originalText">Not translated yet: {{ originalText }}</p>

    <!-- Items -->

    <ul v-if="items.length">

      <li v-for="( _, index ) in items" :key="getKey( index )">

        <button type="button" class="al-row" :aria-expanded="openItem === getKey( index )" @click="toggleItem( index )">

          <span>{{ getTitle( index ) }}</span>

          <EditorIcon :name="openItem === getKey( index ) ? 'up' : 'pen'" :size="15" />

        </button>

        <div v-if="openItem === getKey( index )" class="al-open">

          <ItemFields
            :item="getKey( index )"
            :items="items"
            :reference="reference"
            :definition="definition"
            @close="openItem = undefined"
          />

          <ItemTools
            v-if="!isFixed"
            is-vertical
            class="al-tools"
            :count="items.length"
            :index="index"
            :title="getTitle( index )"
            :is-busy="isBusy"
            :can-remove="canRemove"
            @move="to => move( index, to )"
            @remove="remove( index )"
          />

        </div>

      </li>

    </ul>

    <!-- New item -->

    <NewItemForm
      v-if="isAdding"
      class="al-open"
      :add="add"
      :definition="definition"
      @close="isAdding = false"
    />

    <EditorButton
      v-else-if="definition.canAdd && !isFixed && !isFull"
      icon="plus"
      class="al-add"
      is-outlined
      @click="isAdding = true"
    >
      Add
    </EditorButton>

  </div>

</template>

<style scoped>

.alchemy-list-form {
  position: relative;
  display: grid;
  gap: 3px;
  min-width: 0;
}

.al-label {
  margin: 0;
  color: var(--al-ink);
  font: 500 12px/16px system-ui, sans-serif;
}

p {
  margin: 0;
  color: var(--al-help);
  font: 400 11px/15px system-ui, sans-serif;
}

ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  margin: 0;
  border-bottom: 1px solid var(--al-line);
}

.al-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 32px;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  box-shadow: none;
  color: var(--al-ink);
  font: 400 var(--al-text)/20px system-ui, sans-serif;
  letter-spacing: normal;
  text-align: left;
  text-transform: none;
  cursor: pointer;
}

.al-row span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.al-row .alchemy-icon {
  color: var(--al-help);
}

.al-row:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 1px;
}

.al-open {
  padding: 6px 0 8px;
}

.al-tools {
  margin: 6px -8px 0;
}

.al-add {
  justify-self: start;
}

@media (max-width: 640px) {

  .al-row {
    min-height: var(--al-tap);
  }

}

</style>
