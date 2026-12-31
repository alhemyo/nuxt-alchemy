<script setup lang="ts">

import { findText, selectText } from './new-text'
import { loadDrafts, removePage } from './drafts'
import { languages, saveState, getDefinition, canOpenControl } from './state'

import {
  addPage,
  isFinal,
  findPage,
  openPage,
  findLocale,
  getSiteApp,
  showOnSite,
  pageCollections
} from './pages'

import {
  ref,
  watch,
  computed,
  nextTick,
  onMounted,
  shallowRef,
  useTemplateRef,
  onBeforeUnmount
} from 'vue'

import PageForm from './PageForm.vue'
import ConfirmRow from './ConfirmRow.vue'
import ItemHandle from './ItemHandle.vue'
import PageButton from './PageButton.vue'
import EditorButton from './EditorButton.vue'
import EditorPopover from './EditorPopover.vue'

import type { PageInfo, ListedPage } from '../types'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  as:         string
  items:      ListedPage[]
  itemAs:     string
  canAdd:     boolean
  itemClass?: unknown
  collection: string
}>()

defineSlots<{
  default: ( props: { item: ListedPage, index: number }) => unknown
}>()

const list   = useTemplateRef<HTMLElement>( 'list' )
const active = shallowRef<{ page?: PageInfo, item?: ListedPage, anchor: HTMLElement }>()

const isConfirming = ref( false )

const isBusy = computed(() => saveState.status === 'saving' )

/** Pages are added and removed in the main language only, and only where the project allows it. */

const pages = computed(() => {

  const found  = pageCollections.value.find( item => [ item.name, item.group ].includes( props.collection ))
  const locale = findLocale()
  const own    = found && languages.value[found.name]

  return !locale || !own || own === locale ? found : undefined

})

const hasSwitch = computed(() => pages.value && getDefinition( pages.value.name, 'published' )?.kind === 'switch' )

/** A project's own list may leave out the id, which is then only in the reference. */

function getId({ id, path, $alchemy }: ListedPage ) {

  return $alchemy?.id ?? id ?? path

}

function getAddress({ path }: ListedPage ) {

  return getSiteApp().$localePath?.( path ) ?? path

}

function hasPage( item: ListedPage ) {

  return getSiteApp().$router.resolve( getAddress( item )).matched.length > 0

}

function getTitle({ title }: ListedPage ) {

  return title || 'this page'

}

// ---- [ PLACE OF THE PLUS ]

/** Beside the heading of the list. Without one, the plus is above the list. */

const place = ref<{ top: string, left: string }>()

function findHeading() {

  let before = list.value?.previousElementSibling

  // Without a heading, the plus itself is there

  if ( before?.matches( '.alchemy-add-page' ))
    before = before.previousElementSibling

  return before?.matches( 'h1, h2, h3' ) ? before : [ ...before?.querySelectorAll( 'h1, h2, h3' ) ?? [] ].at( -1 )

}

function followHeading() {

  const heading = findHeading()
  const range   = document.createRange()

  if ( heading )
    range.selectNodeContents( heading )

  const line = [ ...range.getClientRects() ].at( -1 )

  place.value = heading && line
    ? { top: `${line.top + line.height / 2 + window.scrollY}px`, left: `${line.right + window.scrollX + 16}px` }
    : undefined

}

let observer: ResizeObserver | undefined

onMounted(() => {

  observer = new ResizeObserver( followHeading )
  observer.observe( document.body )

  window.addEventListener( 'resize', followHeading )
  followHeading()

})

onBeforeUnmount(() => {

  observer?.disconnect()
  window.removeEventListener( 'resize', followHeading )

})

watch(() => props.items, followHeading, { flush: 'post' })

// ---- [ ONE PAGE ]

function isActive( item: ListedPage ) {

  return Boolean( active.value?.item ) && getId( active.value!.item! ) === getId( item )

}

async function open( anchor: HTMLElement, item: ListedPage ) {

  if ( isActive( item ) ) {

    active.value = undefined
    return

  }

  if ( !await canOpenControl())
    return

  isConfirming.value = false
  active.value       = { item, anchor }

  const page = await findPage( item.path ).catch(() => null )

  if ( page && isActive( item ) )
    active.value = { page, item, anchor }

}

async function visit( item: ListedPage ) {

  active.value = undefined

  await getSiteApp().$router.push( getAddress( item ))

}

async function toggleShown( item: ListedPage ) {

  const { published } = item

  active.value = undefined

  // The status says why, when this fails

  await showOnSite({ id: getId( item ), collection: pages.value!.name }, published === false, published ?? undefined ).catch(() => undefined )

}

async function remove( page: PageInfo ) {

  if ( isFinal( page ) && !isConfirming.value ) {

    isConfirming.value = true
    return

  }

  active.value = undefined

  await removePage( page ).catch(() => undefined )

}

// ---- [ A NEW PAGE ]

async function add( event: MouseEvent ) {

  const anchor = event.currentTarget as HTMLElement

  if ( !await canOpenControl())
    return

  const page = await addPage( pages.value! ).catch(() => undefined )

  if ( !page ) {

    if ( saveState.status !== 'error' )
      active.value = { anchor }

    return

  }

  await loadDrafts().catch(() => undefined )
  await nextTick()

  // Its title can be typed right here, when the list has it as a field

  const index = props.items.findIndex( item => getId( item ) === page.id )
  const label = getDefinition( page.collection, 'title' )?.label
  const title = await findText(() => list.value?.children[index], label )

  if ( !title ) {

    await openPage( page )
    return

  }

  title.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  selectText( title )

}

</script>

<template>

  <!-- Above the list, or beside its heading -->

  <Teleport v-if="canAdd && pages?.canCreate" to="body" :disabled="!place">

    <div class="alchemy-add-page" :class="{ 'al-is-beside': place }" :style="place">

      <PageButton icon="plus" :label="`Add to ${pages.group}`" :disabled="isBusy" @click.prevent.stop="add" />

    </div>

  </Teleport>

  <component :is="as" v-bind="$attrs" ref="list">

    <component
      :is="itemAs"
      v-for="( item, index ) in items"
      :key="getId( item )"
      :class="[ itemClass, { 'alchemy-item': pages } ]"
    >

      <slot :item="item" :index="index" />

      <span v-if="item.published === false" class="alchemy-hidden-tag">Hidden</span>

      <ItemHandle
        v-if="pages"
        :title="getTitle( item )"
        :can-drag="false"
        :is-open="isActive( item )"
        @open="button => open( button, item )"
      />

    </component>

  </component>

  <!-- Something of a new page needs a decision first -->

  <EditorPopover
    v-if="active && !active.item && pages"
    :label="`Add to ${pages.group}`"
    :anchor="active.anchor"
    @close="active = undefined"
  >

    <PageForm
      class="alchemy-item-form"
      :collection="pages"
      @saved="active = undefined"
      @cancel="active = undefined"
    />

  </EditorPopover>

  <EditorPopover
    v-else-if="active?.item"
    :key="getId( active.item )"
    is-at-end
    :label="getTitle( active.item )"
    :anchor="active.anchor"
    @close="active = undefined"
  >

    <ConfirmRow
      v-if="isConfirming && active.page"
      class="al-confirm"
      question="Delete for good?"
      @cancel="active = undefined"
      @confirm="remove( active.page )"
    />

    <div v-else class="al-actions">

      <EditorButton v-if="hasPage( active.item )" icon="right" @click="visit( active.item )">Open</EditorButton>

      <EditorButton v-if="hasSwitch" icon="eye" :disabled="isBusy" @click="toggleShown( active.item )">{{ active.item.published === false ? 'Show' : 'Hide' }}</EditorButton>

      <EditorButton
        icon="bin"
        look="danger"
        label="Remove"
        :disabled="isBusy || !active.page"
        @click="remove( active.page! )"
      />

    </div>

  </EditorPopover>

</template>

<style scoped>

.al-actions {
  display: flex;
}

.al-confirm {
  padding-left: 10px;
}

.alchemy-add-page {
  margin: 0 0 20px;
}

.alchemy-add-page.al-is-beside {
  position: absolute;
  z-index: 10;
  margin: 0;
  transform: translateY(-50%);
}

/* On the site itself, so always light */

.alchemy-hidden-tag {
  display: inline-block;
  width: max-content;
  margin-top: 8px;
  padding: 3px 9px;
  border-radius: 10px;
  background: #f1eff8;
  color: #4a4760;
  font: 400 13px/1.3 system-ui, sans-serif;
  letter-spacing: normal;
  text-transform: none;
}

</style>
