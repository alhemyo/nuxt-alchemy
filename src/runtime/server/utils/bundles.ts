import { findKept } from './drafts'
import { readRecordKey } from './records'
import { isDeepStrictEqual } from 'node:util'

import type { DraftMark, StoredDraft, StoredValue } from './store'
import type { RecordChange, StoredRecord } from './records'

/** One thing an editor changed. Nobody else writes it, so a removal says what it is about. */

export interface BundleEntry {
  at:     number
  key:    string
  /** Missing when there is only a removal. */
  value?: string
  /** Whatever was stored until then is gone, whoever stored it. */
  upTo?:  number
}

/** Everything one editor changed. Each has a place of their own, so two editors never save over each other. */

export interface Bundle {
  entries: BundleEntry[]
  /** Ids of the last changes that were stored. */
  done:    string[]
}

/** A draft that someone else changed at the same time. */

export interface DraftConflict {
  key:    string
  mine:   StoredDraft
  theirs: StoredDraft
}

export type Settle = ( mine: StoredDraft, theirs: StoredDraft ) => unknown

const MAX_DONE = 300

/** Puts the bundles of all editors together. The latest one counts. */

export function mergeBundles( bundles: Iterable<Bundle> ) {

  const ends    = new Map<string, number>()
  const stored  = new Map<string, StoredRecord>()
  const entries = [ ...bundles ].flatMap( bundle => bundle.entries )

  for ( const { key, upTo = 0 } of entries )
    ends.set( key, Math.max( upTo, ends.get( key ) ?? 0 ))

  for ( const { at, key, value } of entries ) {
    if ( value !== undefined && at > ends.get( key )! && at > ( stored.get( key )?.at ?? 0 ))
      stored.set( key, { at, value })
  }

  return stored

}

/**
 * Adds changes to the bundle of the editor who made them.
 *
 * @param others The bundles of everyone else
 * @param settle Combines two versions of a draft, or returns undefined when only the editor can choose
 * @returns the new bundle, and the changes that wait for a decision
 */

export function addChanges( own: Bundle, others: Bundle[], changes: Map<string, RecordChange>, settle: Settle ) {

  const stored    = mergeBundles([ own, ...others ])
  const entries   = new Map( own.entries.map( entry => [ entry.key, entry ]))
  const done      = [ ...own.done ]
  const waiting   = new Map<string, RecordChange>()
  const conflicts = [] as DraftConflict[]

  const known = [ own, ...others ].flatMap( bundle => bundle.entries )

  /** Later than anything known about it, also when the clocks of two servers differ. */

  const getMoment = ( key: string ) => Math.max( Date.now(), ...known.filter( entry => entry.key === key ).map( entry => Math.max( entry.at, entry.upTo ?? 0 ) + 1 ))

  for ( const [ key, change ] of changes ) {

    // Stored already, but the answer got lost

    if ( done.includes( change.id ))
      continue

    const current = stored.get( key )
    const isDraft = readRecordKey( key )[0] === 'drafts'

    // An earlier version of the same change is stored already, but the answer got lost

    const isOwn = change.earlier.some( id => own.done.includes( id )) && own.entries.some( entry => entry.key === key && entry.at === current?.at )
    const seen  = isOwn && current ? current.at : change.seen

    let { value } = change

    // Only what the editor saw is removed. A newer draft of someone else stays.

    if ( value === undefined ) {

      if ( !seen )
        continue

      const upTo = isDraft ? seen : current?.at ?? seen

      entries.set( key, { ...entries.get( key ), at: entries.get( key )?.at ?? 0, key, upTo: Math.max( upTo, entries.get( key )?.upTo ?? 0 ) })
      done.push( change.id )

      continue

    }

    // Ended meanwhile. An assistant that is just getting new tokens must not bring its connection back.

    if ( !current && seen && readRecordKey( key )[0] === 'connections' ) {

      done.push( change.id )

      continue

    }

    if ( isDraft && current && current.at !== seen ) {

      const mine    = JSON.parse( value ) as StoredDraft
      const theirs  = JSON.parse( current.value ) as StoredDraft
      const settled = settle( mine, theirs )

      if ( settled === undefined ) {

        waiting.set( key, change )
        conflicts.push({ key, mine, theirs })

        continue

      }

      value = JSON.stringify({ ...mine, ...markMerged( mine, theirs, settled ), base: theirs.base, value: settled, updatedAt: Date.now() })

    }

    // The draft was published meanwhile, so this one starts from there

    if ( isDraft && !current && change.seen )
      value = startAgain( JSON.parse( value ) as StoredDraft, stored )

    if ( value !== undefined )
      entries.set( key, { at: getMoment( key ), key, value })

    done.push( change.id )

  }

  const bundle: Bundle = { done: done.slice( -MAX_DONE ), entries: [ ...entries.values() ] }

  return { bundle, waiting, conflicts }

}

/** Decides whose draft it is when two versions became one. Nothing of an assistant may look like the work of a person. */

function markMerged( mine: StoredDraft, theirs: StoredDraft, value: unknown ): DraftMark {

  const { assistant, editorName, editorEmail } = mine

  // An assistant keeps what someone wrote in the meantime

  if ( assistant )
    return { assistant, editorName, editorEmail, kept: findKept( theirs ) ?? mine.kept }

  const kept = mine.kept ?? theirs.kept

  // This editor didn't see yet what the assistant wrote, and gets their own version back when they undo it

  if ( theirs.assistant && !isDeepStrictEqual( value, mine.value ))
    return { assistant: theirs.assistant, editorName: theirs.editorName, editorEmail: theirs.editorEmail, kept: findKept({ ...mine, kept }) }

  return { kept, assistant, editorName, editorEmail }

}

/** @returns undefined when it says the same as what is published by now */

function startAgain( draft: StoredDraft, stored: Map<string, StoredRecord> ) {

  const published = stored.get( JSON.stringify([ 'published', draft.collection, draft.id, draft.field ]))

  if ( !published )
    return JSON.stringify( draft )

  const { value } = JSON.parse( published.value ) as StoredValue

  return JSON.stringify( value ) === JSON.stringify( draft.value ) ? undefined : JSON.stringify({ ...draft, base: value })

}

/**
 * Leaves out what no longer says anything: values that someone else replaced, and removals of what is gone.
 *
 * @param isUseless Tells whether a value that still counts isn't needed any more
 */

export function tidyBundle( own: Bundle, others: Bundle[], isUseless: ( key: string, value: string ) => boolean ): Bundle {

  const stored = mergeBundles([ own, ...others ])
  const theirs = others.flatMap( bundle => bundle.entries )

  const entries = own.entries.flatMap<BundleEntry>(({ at, key, upTo, value }) => {

    const isCurrent = value !== undefined && stored.get( key )?.at === at && !isUseless( key, value )
    const isNeeded  = upTo !== undefined && theirs.some( entry => entry.key === key && entry.value !== undefined && entry.at <= upTo )

    return isCurrent || isNeeded ? { at, key, value: isCurrent ? value : undefined, upTo: isNeeded ? upTo : undefined } : []

  })

  return { ...own, entries }

}
