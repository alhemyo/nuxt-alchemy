import { reportSave } from './state'
import { ref, shallowRef } from 'vue'
import { revertChange } from './content'
import { findNearestSpot } from './spots'

import type { DocumentRef } from '../types'

type FieldRef = DocumentRef & { field: string }

/** The last change someone saved here. */

interface LastChange {
  /** Key to undo it, or to make it again. */
  key:       string
  field:     string
  isUndone:  boolean
  reference: DocumentRef
}

/** How long the note about a change stays. Its keys work for longer. */

const NOTE_TIME = 8000

export const lastChange  = shallowRef<LastChange>()

/** Whether the change has a note beside it. */

export const isNoteShown = ref( false )

let timer: ReturnType<typeof setTimeout> | undefined

/** @param isQuiet Whether something else on the screen offers to undo it */

export function noteChange({ id, field, collection }: FieldRef, key: string | undefined, isQuiet = false ) {

  lastChange.value = key ? { key, field, isUndone: false, reference: { id, collection } } : undefined

  showNote( Boolean( key ) && !isQuiet )

}

export function forgetChange() {

  lastChange.value = undefined

  showNote( false )

}

function showNote( isShown: boolean ) {

  isNoteShown.value = isShown

  releaseNote()

}

/** Keeps the note while someone is about to use it. */

export function holdNote() {

  clearTimeout( timer )

}

export function releaseNote() {

  clearTimeout( timer )

  if ( isNoteShown.value )
    timer = setTimeout(() => isNoteShown.value = false, NOTE_TIME )

}

let isBusy = false

/** Undoes the last change, or makes it again. */

export async function toggleChange() {

  const change = lastChange.value

  if ( !change || isBusy )
    return

  isBusy = true

  try {

    const key = await revertChange( change.key )

    // Something else may have been saved meanwhile

    if ( lastChange.value !== change )
      return

    lastChange.value = key ? { ...change, key, isUndone: !change.isUndone } : undefined

    showNote( Boolean( key ))

  }
  catch {

    // The status says why

    if ( lastChange.value === change )
      forgetChange()

  }
  finally {

    isBusy = false

  }

}

/**
 * Undoes and redoes with the keys everyone knows. In a field, they belong to what is being typed. A change that
 * can't be seen here stays, or it would be undone without anyone noticing.
 */

export function handleUndoKeys( event: KeyboardEvent ) {

  const isRedo = ( event.key.toLowerCase() === 'z' && event.shiftKey ) || event.key.toLowerCase() === 'y'
  const isUndo = event.key.toLowerCase() === 'z' && !event.shiftKey

  if ( !( event.metaKey || event.ctrlKey ) || event.altKey || ( !isUndo && !isRedo ) || isTyping( event.target ))
    return

  const change = lastChange.value

  if ( !change || change.isUndone !== isRedo || !findNearestSpot( change.reference, change.field ))
    return

  event.preventDefault()
  reportSave( 'idle' )
  toggleChange()

}

function isTyping( target: EventTarget | null ) {

  return target instanceof HTMLElement && ( target.isContentEditable || target.matches( 'input, select, textarea' ))

}
