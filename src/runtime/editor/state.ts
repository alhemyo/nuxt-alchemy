import { until } from './until'
import { findDefinition } from '../shared/definitions'
import { ref, reactive, shallowRef } from 'vue'

import type { Editor } from '../server/utils/session'
import type { FieldDefinition } from '../types'

type SaveStatus = 'idle' | 'saving' | 'saved' | 'error'

/** What can be done about a message, such as trying again. */

export interface StatusAction {
  run:   () => unknown
  label: string
}

/**
 * Shared by the bar and every editable field. Loaded with the editor, so never on the server.
 */

export const editor        = ref<Editor | null>( null )
export const settings      = ref<string[]>([])
export const loginPath     = ref( '' )
export const canPublish    = ref( false )

export const saveState     = reactive({ status: 'idle' as SaveStatus, message: '' })

export const statusAction  = shallowRef<StatusAction>()

/** Languages by collection. Content that is the same in every language is not in here. */

export const languages     = shallowRef<Record<string, string>>({})

/** Fields by collection, with the control each one needs. */

export const definitions   = shallowRef<Record<string, FieldDefinition[]>>({})

/** Fields that differ from what is stored: being changed, still saving, or refused by the server. */

export const unsavedFields = reactive( new Set<symbol>())

/** The one control that is open on the page. */

export const openControl   = shallowRef<symbol>()

/** Requests on their way to the server. */

const pending = ref( 0 )

/** Runs something that others have to wait for, such as a save. */

export async function runPending<T>( work: () => Promise<T> ) {

  pending.value++

  try {

    return await work()

  }
  finally {

    pending.value--

  }

}

/** Leaves the current field, which starts saving it, and waits until everything is stored. */

export async function settle() {

  const field = document.activeElement

  if ( field instanceof HTMLElement && field.closest( '.alchemy-ui, .alchemy-text, .alchemy-rich-text' ) && field.matches( 'input, textarea, [contenteditable]' ))
    field.blur()

  await until(() => !pending.value )

}

/** Tells whether a control may open, once the last one is done. */

export async function canOpenControl() {

  await settle()

  return !hasUnsaved()

}

/** Explains what to do first, instead of closing something and losing its change. */

export function hasUnsaved() {

  // A message about the field itself says more

  if ( unsavedFields.size && saveState.status !== 'error' )
    reportSave( 'error', 'Something isn\'t saved yet. Correct it, or press Esc there to undo.' )

  return unsavedFields.size > 0

}

/** Shows how a save went. Without a message, only screen readers hear about it. */

export function reportSave( status: SaveStatus, message = '', action?: StatusAction ) {

  saveState.status   = status
  saveState.message  = message
  statusAction.value = action

}

export function getDefinition( collection: string, field: string ) {

  return findDefinition( definitions.value[collection] ?? [], field )

}
