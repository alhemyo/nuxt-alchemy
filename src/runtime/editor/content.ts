import { ref } from 'vue'
import { refreshNuxtData } from '#imports'
import { noteChange } from './undo'
import { reportSave, runPending } from './state'
import { useTimeZone, loadTimeZone, getFirstTimeZone } from './time-zone'

import type {
  TextEdit,
  SavedText,
  FieldValue,
  ListChange,
  DocumentRef,
  FieldChange,
  EditableText
} from '../types'

/** Goes up whenever the page's content was loaded again. */

export const contentVersion = ref( 0 )

/** Loads the page's content again, including what the project's own endpoints calculate from it. */

export async function refreshContent() {

  // One failing endpoint of the project must not look like a failed save

  await refreshNuxtData().catch(() => undefined )

  contentVersion.value++

}

/** Why the server refused a change, in words for the editor. */

export class SaveError extends Error {

  /** Messages by field, for a new item of a list. */

  problems: Record<string, string>

  /** Whether the server never answered, so the same change can work a moment later. */

  isLost:   boolean

  constructor( message: string, problems: Record<string, string> = {}, isLost = false ) {

    super( message )

    this.isLost   = isLost
    this.problems = problems

  }

}

/**
 * Sends one value to the server, which cleans, validates and stores it. Null removes it.
 *
 * @returns the value as it was stored
 * @throws {SaveError}
 */

export async function saveField( change: FieldChange ) {

  await keepTimeZone( change.collection, change.value )

  return send<FieldValue | null>( '/api/_alchemy/field', change )

}

/**
 * Adds, removes, restores or moves one item of a list.
 *
 * @returns the whole list as it was stored, and after a removal the key to bring the item back
 * @throws {SaveError}
 */

export async function saveList( change: ListChange ) {

  if ( change.action === 'add' )
    await keepTimeZone( change.collection, change.value )

  const result = await runPending(() => request<unknown[]>( '/api/_alchemy/list', change ))

  // After a removal, the status has a button for it

  noteChange( change, result.revert, change.action === 'remove' )

  return result

}

/**
 * Keeps the editor's time zone for the whole site, before its first exact time is saved.
 *
 * @throws {SaveError} when someone else chose another one meanwhile, because the time was meant differently
 */

export async function keepTimeZone( collection: string, value: unknown ) {

  const change = getFirstTimeZone( collection, value )

  if ( !change )
    return

  try {

    await runPending(() => request( '/api/_alchemy/field', change ))
    useTimeZone( change.value )

  }
  catch ( error ) {

    // The form then says which one counts, and the time can be checked and saved again

    await loadTimeZone().catch(() => undefined )
    throw error

  }

}

/** Loads a Markdown text, ready to be edited. */

export function loadText({ id, collection }: DocumentRef, field: string ) {

  return $fetch<EditableText>( '/api/_alchemy/text', { query: { id, field, collection } })

}

/**
 * Saves a whole Markdown text.
 *
 * @returns the text as it was stored
 * @throws {SaveError}
 */

export function saveText( edit: TextEdit ) {

  return send<SavedText>( '/api/_alchemy/text', edit )

}

/**
 * Takes back a change that was just saved.
 *
 * @returns the key to make it again
 * @throws {SaveError}
 */

export async function revertChange( key: string ) {

  return ( await runPending(() => request( '/api/_alchemy/undo', { key }, 'POST' ))).revert

}

/** Turns a failed request into words. */

export function describeFailure( error: unknown ) {

  const { data, statusCode } = error as { data?: { message?: string, data?: { problems?: Record<string, string> } }, statusCode?: number }

  // An unexpected error of the server says nothing that helps

  const message = statusCode === 500 ? undefined : data?.message

  return new SaveError( message ?? 'Couldn\'t save. Your text is still here.', data?.data?.problems, !message )

}

/** Offers to send a change again, when it only got lost on the way. */

export function offerRetry( error: unknown, run: () => unknown ) {

  if ( error instanceof SaveError && error.isLost )
    reportSave( 'error', error.message, { run, label: 'Try again' })

}

/** Offers another try, and leaves any other reason to the form, which shows it beside the field. */

export function reportProblem( error: unknown, run: () => unknown ) {

  reportSave( 'error' )
  offerRetry( error, run )

}

async function send<T>( address: string, change: TextEdit | FieldChange ) {

  const { value, revert } = await runPending(() => request<T>( address, change ))

  noteChange( change, revert )

  return value

}

async function request<T>( address: string, change: TextEdit | FieldChange | ListChange | { key: string }, method: 'POST' | 'PATCH' = 'PATCH' ) {

  reportSave( 'saving' )

  try {

    const { undo, value, revert, target } = await $fetch<{ undo?: string, value: T, revert?: string, target: 'file' | 'draft' }>( address, { method, body: change })

    // After a change to a content file, Nuxt Content reloads the page's content by itself

    if ( target === 'draft' )
      await refreshContent()

    reportSave( 'saved' )

    return { undo, value, revert }

  }
  catch ( error ) {

    const failure = describeFailure( error )

    reportSave( 'error', failure.message )
    throw failure

  }

}
