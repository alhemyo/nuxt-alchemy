<script setup lang="ts">

import { getAddress } from './images'
import { LIGHT, createEdit } from '../shared/image-edits'

import {
  ref,
  computed,
  onMounted,
  shallowRef,
  useTemplateRef,
  onBeforeUnmount
} from 'vue'

import {
  SHAPES,
  isEdited,
  moveCrop,
  turnEdit,
  fitShape,
  mirrorEdit,
  resizeCrop,
  getTurnedSize
} from './crop'

import EditorIcon from './EditorIcon.vue'
import PanelSwitch from './PanelSwitch.vue'
import EditorButton from './EditorButton.vue'

import type { ImageEdit } from '../shared/image-edits'
import type { Shape, Corner } from './crop'

const props = defineProps<{
  path:          string
  hasBack:       boolean
  problem?:      string
  isSaving:      boolean
  /** The shape is then given. */
  isForSharing?: boolean
}>()

const emit = defineEmits<{
  use:   [ edit: ImageEdit | undefined ]
  back:  []
  close: []
}>()

const CORNERS: { name: string, value: Corner }[] = [
  { name: 'Top left corner',     value: 'nw' },
  { name: 'Top right corner',    value: 'ne' },
  { name: 'Bottom left corner',  value: 'sw' },
  { name: 'Bottom right corner', value: 'se' }
]

/** Room around the picture, also for the corners of the frame. */

const SPACE = 28

/** How far an arrow key goes. */

const STEP = 0.02

const ARROWS: Record<string, [ number, number ]> = {
  ArrowUp:    [ 0, -STEP ],
  ArrowDown:  [ 0, STEP ],
  ArrowLeft:  [ -STEP, 0 ],
  ArrowRight: [ STEP, 0 ]
}

const firstShape: Shape = props.isForSharing ? 'shared' : 'free'

const room     = ref({ width: 0, height: 0 })
const stage    = useTemplateRef<HTMLElement>( 'stage' )
const size     = ref<{ width: number, height: number }>()
const edit     = shallowRef( createEdit())
const start    = shallowRef( edit.value )
const shape    = ref<Shape>( firstShape )
const isBroken = ref( false )

const hasChanged = computed(() => isEdited( edit.value ))

// ---- [ PLACE ]

/** The turned picture, as large as there is room. */

const shown = computed(() => {

  if ( !size.value )
    return { width: 0, height: 0 }

  const { width, height } = getTurnedSize( size.value, edit.value.turns )

  const scale = Math.max( 0, Math.min(( room.value.width - 2 * SPACE ) / width, ( room.value.height - 2 * SPACE ) / height ))

  return { width: width * scale, height: height * scale }

})

const frameStyle = computed(() => {

  const { x, y, width, height } = edit.value.crop

  return { left: `${x * 100}%`, top: `${y * 100}%`, width: `${width * 100}%`, height: `${height * 100}%` }

})

/** The picture itself keeps its own sides, also when it is turned. */

const imageStyle = computed(() => {

  const { width, height } = getTurnedSize( shown.value, edit.value.turns )
  const { light, turns, isMirrored } = edit.value

  return {
    width:     `${width}px`,
    height:    `${height}px`,
    filter:    `brightness(${light / 100})`,
    transform: `translate(-50%, -50%) scaleX(${isMirrored ? -1 : 1}) rotate(${turns * 90}deg)`
  }

})

function handleLoad( event: Event ) {

  const { naturalWidth: width, naturalHeight: height } = event.target as HTMLImageElement

  size.value = { width, height }
  reset()

}

let observer: ResizeObserver | undefined

onMounted(() => {

  observer = new ResizeObserver(([ entry ]) => {
    room.value = { width: entry!.contentRect.width, height: entry!.contentRect.height }
  })

  observer.observe( stage.value! )

})

onBeforeUnmount(() => observer?.disconnect())

// ---- [ CHANGES ]

/** Moves the frame, or one of its corners. */

function change( from: ImageEdit['crop'], corner: Corner | undefined, x: number, y: number ) {

  if ( !size.value )
    return

  const crop = corner ? resizeCrop( from, corner, x, y, shape.value, getTurnedSize( size.value, edit.value.turns )) : moveCrop( from, x, y )

  edit.value = { ...edit.value, crop }

}

/** Follows the pointer until it is let go, also outside of the frame. */

function drag( event: PointerEvent, corner?: Corner ) {

  if ( event.button !== 0 )
    return

  const handle = event.currentTarget as HTMLElement
  const from   = edit.value.crop

  const follow = ( moved: PointerEvent ) => change( from, corner, ( moved.clientX - event.clientX ) / shown.value.width, ( moved.clientY - event.clientY ) / shown.value.height )

  const stop = () => {
    handle.removeEventListener( 'pointermove', follow )
    handle.removeEventListener( 'pointerup', stop )
    handle.removeEventListener( 'pointercancel', stop )
  }

  handle.setPointerCapture( event.pointerId )
  handle.addEventListener( 'pointermove', follow )
  handle.addEventListener( 'pointerup', stop )
  handle.addEventListener( 'pointercancel', stop )

}

function handleKey( event: KeyboardEvent, corner?: Corner ) {

  const step = ARROWS[event.key]

  if ( !step )
    return

  event.preventDefault()
  change( edit.value.crop, corner, ...step )

}

function chooseShape( value: Shape ) {

  shape.value = value

  // Any frame is a free one, so the current one can stay

  if ( size.value && value !== 'free' )
    edit.value = { ...edit.value, crop: fitShape( value, getTurnedSize( size.value, edit.value.turns )) }

}

function turn() {

  if ( size.value )
    edit.value = turnEdit( edit.value, shape.value, size.value )

}

function setLight( event: Event ) {

  edit.value = { ...edit.value, light: Number(( event.target as HTMLInputElement ).value ) }

}

function reset() {

  edit.value = createEdit()
  chooseShape( firstShape )
  start.value = edit.value

}

</script>

<template>

  <header>

    <EditorButton v-if="hasBack" icon="left" label="All pictures" @click="emit( 'back' )" />

    <h2>Crop</h2>

    <EditorButton icon="x" label="Close" @click="emit( 'close' )" />

  </header>

  <!-- Picture -->

  <div ref="stage" class="al-stage">

    <div class="al-picture" :style="{ width: `${shown.width}px`, height: `${shown.height}px` }">

      <img
        :src="getAddress( path )"
        alt=""
        draggable="false"
        :style="imageStyle"
        @load="handleLoad"
        @error="isBroken = true"
      >

      <template v-if="size">

        <div class="al-shade"><div :style="frameStyle" /></div>

        <div class="al-frame" :style="frameStyle">

          <button
            type="button"
            class="al-inside"
            aria-label="Move the frame"
            @pointerdown="event => drag( event )"
            @keydown="event => handleKey( event )"
          ><i /><i /></button>

          <button
            v-for="corner in CORNERS"
            :key="corner.value"
            type="button"
            class="al-corner"
            :class="`al-${corner.value}`"
            :aria-label="corner.name"
            @pointerdown="event => drag( event, corner.value )"
            @keydown="event => handleKey( event, corner.value )"
          />

        </div>

      </template>

    </div>

  </div>

  <!-- Tools -->

  <div class="al-tools">

    <PanelSwitch
      v-if="!isForSharing"
      class="al-shapes"
      label="Shape"
      :items="SHAPES"
      :value="shape"
      @choose="chooseShape"
    />

    <div class="al-group">

      <EditorButton icon="turn" label="Turn" @click="turn" />

      <EditorButton icon="mirror" label="Mirror" @click="edit = mirrorEdit( edit )" />

    </div>

    <label title="Light">

      <EditorIcon name="sun" :size="18" />

      <input
        type="range"
        aria-label="Light"
        :min="LIGHT.min"
        :max="LIGHT.max"
        :value="edit.light"
        @input="setLight"
      >

    </label>

  </div>

  <footer>

    <p v-if="problem || isBroken" role="alert">{{ problem || 'Could not open this picture. Try another one.' }}</p>

    <div class="al-actions">

      <EditorButton v-if="edit !== start" class="al-reset" :disabled="isSaving" @click="reset">Start over</EditorButton>

      <EditorButton look="main" :disabled="!size || isSaving" @click="emit( 'use', hasChanged ? edit : undefined )">{{ isSaving ? 'Saving…' : 'Use picture' }}</EditorButton>

    </div>

  </footer>

</template>

<style scoped>

header {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  padding: 16px 16px 16px 14px;
}

h2 {
  flex: 1;
  margin: 0;
  color: inherit;
  font: 600 16px/22px system-ui, sans-serif;
  letter-spacing: normal;
}

h2:first-child {
  padding-left: 10px;
}

/* ---- [ PICTURE ] */

.al-stage {
  display: grid;
  flex: 1 1 0;
  place-items: center;
  min-height: 0;
  overflow: hidden;
  background: var(--al-shade);
}

.al-picture {
  position: relative;
}

.al-shade {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}

.al-shade div {
  position: absolute;
  box-shadow: 0 0 0 3000px rgb(20 18 28 / 58%);
}

img {
  position: absolute;
  top: 50%;
  left: 50%;
  display: block;
  max-width: none;
  max-height: none;
  margin: 0;
  user-select: none;
}

.al-frame {
  position: absolute;
}

.al-inside,
.al-corner {
  position: absolute;
  min-width: 0;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  touch-action: none;
}

.al-inside {
  inset: 0;
  width: 100%;
  height: 100%;
  border-radius: 0;
  box-shadow: 0 0 0 1.5px #fff;
  cursor: move;
}

/* Two boxes make the lines at every third */

.al-inside i {
  position: absolute;
  inset: 0 33.33%;
  border: solid rgb(255 255 255 / 55%);
  border-width: 0 1px;
}

.al-inside i + i {
  inset: 33.33% 0;
  border-width: 1px 0;
}

/* Larger than it looks, so it is easy to grab */

.al-corner {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  box-shadow: none;
  transform: translate(-50%, -50%);
}

.al-corner::before {
  width: 14px;
  height: 14px;
  border: 2px solid #5b48d6;
  border-radius: 50%;
  background: #fff;
  content: '';
}

.al-nw,
.al-sw {
  left: 0;
}

.al-ne,
.al-se {
  left: 100%;
}

.al-nw,
.al-ne {
  top: 0;
}

.al-sw,
.al-se {
  top: 100%;
}

.al-nw,
.al-se {
  cursor: nwse-resize;
}

.al-ne,
.al-sw {
  cursor: nesw-resize;
}

.al-inside:focus-visible,
.al-corner:focus-visible {
  outline: 2px solid #6d5ae6;
  outline-offset: 1px;
}

/* ---- [ TOOLS ] */

.al-tools {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 20px;
  padding: 12px 24px;
}

.al-shapes {
  flex: 0 1 370px;
  margin: 0;
}

.al-group,
label {
  display: flex;
  align-items: center;
  gap: 6px;
}

label {
  margin: 0;
}

input {
  width: 130px;
  min-width: 0;
  margin: 0;
  padding: 0;
  accent-color: #6d5ae6;
  cursor: pointer;
}

footer {
  display: flex;
  flex: none;
  align-items: center;
  gap: 16px;
  padding: 12px 24px 14px;
  border-top: 1px solid var(--al-line);
}

p {
  flex: 1;
  margin: 0;
  color: var(--al-red);
}

.al-actions {
  display: flex;
  gap: 8px;
  margin-left: auto;
}

.al-reset {
  color: var(--al-mute);
}

@media (max-width: 640px) {

  header {
    padding: 10px 6px;
  }

  .al-corner {
    width: 44px;
    height: 44px;
  }

  .al-tools {
    flex-wrap: wrap;
    justify-content: flex-start;
    gap: 4px 12px;
    padding: 12px 16px 4px;
  }

  .al-shapes {
    flex: 1 0 100%;
  }

  .al-group {
    margin-left: -10px;
  }

  label {
    flex: 1;
  }

  input {
    flex: 1;
    height: 44px;
  }

  footer {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
    padding: 12px 16px 16px;
  }

  .al-actions {
    margin: 0;
  }

  .al-actions .alchemy-button {
    flex: 1;
  }

  .al-reset {
    border: 1px solid var(--al-field);
    color: var(--al-ink);
  }

}

</style>
