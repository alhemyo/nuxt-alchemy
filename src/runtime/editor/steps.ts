import { computed, shallowRef } from 'vue'
import { findSpot, unfoldSpot, getSpotName, findNearestSpot } from './spots'
import { settle, hasUnsaved, openControl } from './state'

import type { PageTask, DocumentRef } from '../types'

/** One thing to do on the page that is open. */

export interface Step {
  /** Words or an address to look for inside the field. */
  cue?:      string
  kind:      PageTask['kind']
  /** Shown beside the field, instead of what is usual for its kind. */
  note?:     string
  field:     string
  /** How often the same words come before in a long text. */
  index?:    number
  reference: DocumentRef
}

interface Steps {
  items:   Step[]
  index:   number
  /** Runs after the last one. */
  finish: () => unknown
}

/** What someone chose in a list and is working on now, one after the other. */

export const steps       = shallowRef<Steps>()

export const currentStep = computed(() => steps.value?.items[steps.value.index] )

/** An editor of its own loads after the page, and a form after a click. */

const PATIENCE = 4000

/** After this, the list around a field has to do. */

const SHORT_PATIENCE = 1500

export async function startSteps( items: Step[], finish: Steps['finish'] ) {

  steps.value = { items, finish, index: 0 }

  await openStep()

}

export function endSteps() {

  steps.value = undefined

}

/** Saves what was typed, and goes on. Something that can't be saved stays where it is. */

export async function finishStep() {

  const current = steps.value

  await settle()

  if ( !current || steps.value !== current || hasUnsaved())
    return

  openControl.value = undefined

  if ( current.index + 1 < current.items.length ) {

    steps.value = { ...current, index: current.index + 1 }
    await openStep()

    return

  }

  endSteps()
  current.finish()

}

async function openStep() {

  const step = currentStep.value

  if ( !step )
    return

  const name = getSpotName( step.reference, step.field )

  const element = await waitFor(() => findSpot( name ), SHORT_PATIENCE )
    ?? await waitFor(() => findNearestSpot( step.reference, step.field ))

  unfoldSpot( name )

  if ( element && currentStep.value === step )
    await activateSpot( element, step )

}

// ---- [ OPENING ]

/** Waits for something to appear on the page. */

export async function waitFor<T>( find: () => T | null | undefined, patience = PATIENCE ) {

  const end = Date.now() + patience

  for (;;) {

    const found = find()

    if ( found || Date.now() > end )
      return found ?? undefined

    await new Promise( done => setTimeout( done, 50 ))

  }

}

/** Name of the event that opens a place inside a rich text, which looks for it itself. */

export const OPEN_EVENT = 'alchemy-open'

export type OpenDetail = Pick<Step, 'cue' | 'index'> | undefined

/** Makes a field ready to type in, wherever it is. */

export async function activateSpot( element: HTMLElement, { cue, kind, field, index, reference }: Step ) {

  const richText = element.matches( '.alchemy-rich-text' ) ? element : element.querySelector( '.alchemy-rich-text' )
  const place    = kind === 'translate' ? undefined : cue

  // It can be long, so it goes to the place itself

  if ( richText && place ) {

    richText.dispatchEvent( new CustomEvent<OpenDetail>( OPEN_EVENT, { detail: { index, cue: place } }))
    return

  }

  const isSmooth = !window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches

  element.scrollIntoView({ block: 'center', behavior: isSmooth ? 'smooth' : 'auto' })

  if ( richText ) {

    richText.dispatchEvent( new CustomEvent( OPEN_EVENT ))
    return

  }

  // A list is only the nearest place

  if ( !element.dataset.alchemyFields?.split( ' ' ).includes( getSpotName( reference, field )))
    return

  // Everything besides plain text has a form that opens with a click

  const isText = element.isContentEditable

  if ( isText )
    element.focus({ preventScroll: true })
  else if ( element.getAttribute( 'role' ) === 'button' )
    element.click()

  if ( isText && kind === 'fill' && cue )
    selectWords( element, cue )

  // The text is open with its link below, or the picture with its description

  if ( element.closest( '.alchemy-ui' ) || ( isText && kind !== 'link' )) {

    if ( !isText )
      element.querySelector<HTMLElement>( 'input, select, textarea' )?.focus({ preventScroll: true })

    return

  }

  const input = await waitFor(() => document.querySelector<HTMLElement>( '.alchemy-popover input:not( [hidden] ):not( [type="file"] )' ))

  input?.focus({ preventScroll: true })

}

/** Selects words inside a plain text, so typing replaces them. */

function selectWords( element: HTMLElement, words: string ) {

  const node  = element.firstChild
  const start = node?.textContent?.indexOf( words ) ?? -1

  if ( node && start >= 0 )
    window.getSelection()?.setBaseAndExtent( node, start, node, start + words.length )

}
