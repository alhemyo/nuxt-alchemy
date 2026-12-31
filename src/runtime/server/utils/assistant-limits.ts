import { getDrafts } from './drafts'
import { createError } from 'h3'

import type { DraftRef } from './draft-scope'

/** How many changes one call may hold. A person should still be able to follow what happens. */

export const MAX_CHANGES = 50

/** How many drafts of an editor's assistants may wait. Then someone has to look at them first. */

export const MAX_WAITING = 500

/** With drafts on GitHub, every call is one save, and all editors together have about 165 of them in an hour. */

export const MAX_CALLS = 60

const HOUR = 60 * 60 * 1000

/** When each editor's assistants changed something. Each server counts for itself, which is close enough. */

const calls = new Map<string, number[]>()

/** Counts a call that changes something, and refuses when there were too many. */

export function noteCall( email: string ) {

  const recent = ( calls.get( email ) ?? [] ).filter( time => time > Date.now() - HOUR )

  if ( recent.length >= MAX_CALLS ) {

    const minutes = Math.ceil(( recent[0]! + HOUR - Date.now()) / 60_000 )

    throw createError({ statusCode: 429, message: `That was a lot of changes in one hour. Go on in ${minutes} minutes, with more changes in each call.` })

  }

  calls.set( email, [ ...recent, Date.now() ])

}

/** Refuses another draft when too many wait already. Changing one of them again is fine. */

export function assertRoom( email: string, { id, field, collection }: DraftRef ) {

  const waiting = getDrafts().filter( draft => draft.assistant && draft.editorEmail === email )
  const isKnown = waiting.some( draft => draft.id === id && draft.collection === collection && ( field === draft.field || field.startsWith( `${draft.field}.` )))

  if ( waiting.length >= MAX_WAITING && !isKnown )
    throw createError({ statusCode: 429, message: `${MAX_WAITING} changes wait under Publish already. Ask the editor to publish or undo some of them first.` })

}
