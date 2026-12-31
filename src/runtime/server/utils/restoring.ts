import { mergeTexts } from './text-changes'
import { isMarkdown } from './draft-texts'
import { createError } from 'h3'
import { isDeepStrictEqual } from 'node:util'
import { bringBackUploads } from './image-changes'
import { isKnown, getUploadPath, findMissingUploads } from './uploads'
import { IMAGES } from './image-state'
import { findCurrentText } from './texts'
import { findFieldSchema } from './schema'
import { findById, getPublishedDocument } from './document'
import { applyDrafts, updateDraft } from './drafts'
import { readStored, TEXT_FIELD } from './published'
import { isAllowed, findFieldChanges } from './history-changes'
import { isAsSeen } from './changes'
import { getEditableCollection } from './collections'
import { isSamePage, writeCurrentFile } from './page-files'
import { getSlug, getMovedId } from './page-ids'
import { followPage } from './moved-pages'
import { isMove, PAGE_FIELD, getPageState, getPageLanguages } from './page-state'

import {
  undoPage,
  deletePage,
  addPageDraft,
  changeAddress,
  findAddressProblem
} from './page-changes'

import type { Editor } from './session'
import type { H3Event } from 'h3'
import type { CreatedPage, DeletedPage, MovedAddress } from './page-state'
import type { DocumentRef, HistoryState, ContentChange } from '../../types'

/** A change of an earlier version, next to what editors see now. */

export interface Comparison {
  state?:  HistoryState
  change:  ContentChange
  /** Deleted images and files that come back with it. */
  uploads?: string[]
  /** Makes a draft that brings back what was there before the change. */
  restore: ( editor: Editor ) => unknown
}

type Documents = Map<string, Promise<object>>

/** Finds out for each change of a version whether it can be undone, and what that would do. */

export function compareChanges( event: H3Event, changes: ContentChange[] ) {

  // Many changes are in the same document

  const documents: Documents = new Map()

  return Promise.all( changes.map( async change => {

    if ( change.collection === IMAGES )
      return compareImage( change )

    // The page may have another address by now. The browser knows the change by the one it had.

    const current = { ...change, ...await findCurrent( event, change ) }

    return { ...await compare( event, current, documents ), change }

  }))

}

async function findCurrent( event: H3Event, change: ContentChange ) {

  const isDeleted = change.field === PAGE_FIELD && ( change.value as DeletedPage ).action === 'delete'

  if ( isDeleted || !getEditableCollection( change.collection ).hasPages )
    return {}

  const { id, collection } = await followPage( event, change )

  return { id, collection }

}

function compare( event: H3Event, change: ContentChange, documents: Documents ) {

  if ( change.field === PAGE_FIELD )
    return isMove( change.value ) ? compareAddress( event, change, change.value ) : comparePage( event, change )

  return change.field === TEXT_FIELD ? compareText( event, change ) : compareField( event, change, documents )

}

/**
 * Brings back what was there before some changes, as drafts of the editor.
 *
 * @param isConfirmed Whether to do so where something newer gets lost
 * @returns how many changes were undone
 */

export async function restoreChanges( event: H3Event, changes: ContentChange[], editor: Editor, isConfirmed: boolean ) {

  const compared = await compareChanges( event, changes )
  const open     = compared.filter(({ state }) => state === undefined || state === 'changed' )

  if ( !isConfirmed && open.some(({ state }) => state === 'changed' ))
    throw createError({ statusCode: 409, message: 'This was changed again since. Check it and try again.' })

  // Before anything else, as an upload that can't be found again leaves a hole in a page

  await bringBackUploads( event, open.flatMap( item => item.uploads ?? [] ), editor )

  // Pages can still be refused, so they go first

  for ( const { restore } of open.toSorted(( a, b ) => Number( b.change.field === PAGE_FIELD ) - Number( a.change.field === PAGE_FIELD )))
    await restore( editor )

  return open.length

}

// ---- [ FIELDS ]

async function compareField( event: H3Event, change: ContentChange, documents: Documents ): Promise<Comparison> {

  const collection = getEditableCollection( change.collection )
  const key        = `${change.collection} ${change.id}`

  if ( !documents.has( key ))
    documents.set( key, getPublishedDocument( event, change ))

  const document = await find( documents.get( key )! )

  if ( !document )
    return lock( change )

  const published = readStored( document, change.field, collection )
  const current   = readStored( applyDrafts( document, change, collection ), change.field, collection )

  if ( isMarkdown( change ) && [ change.base, change.value, current ].every( item => typeof item === 'string' ))
    return compareTexts( change, current as string, published )

  const { base, value } = change
  const schema          = findFieldSchema( collection.schema, change.field )!

  // A page shows a default, or a switch that is off, for a value that isn't in the file

  const isEqual = ( a: unknown, b: unknown ) => isDeepStrictEqual( a, b ) || ( !Array.isArray( a ) && ( isAsSeen( schema, a, b ) || isAsSeen( schema, b, a )))

  if ( isEqual( current, base ))
    return { change, state: 'undone', restore: () => {} }

  if ( !isAllowed( change, base ))
    return lock( change )

  return {
    change,
    state:   isEqual( current, value ) ? undefined : 'changed',
    uploads: findMissingUploads( base, current ),
    restore: editor => updateDraft( change, published, editor, () => base )
  }

}

async function compareText( event: H3Event, change: ContentChange ): Promise<Comparison> {

  // Refuses a page that is gone

  const document = await find( getPublishedDocument( event, change ))
  const text     = document && await find( findCurrentText( event, change ))

  // A translation without a text of its own shows the main language, which must not get into it

  return text ? compareTexts( change, text.isOwn ? text.stored ?? '' : '', text.published ) : lock( change )

}

/** Takes only this change out of a text, so everything that was written since stays. */

function compareTexts( change: ContentChange, current: string, published: unknown ): Comparison {

  const [ base, value ]     = [ String( change.base ), String( change.value ) ]
  const { text, conflicts } = mergeTexts( value, base, current )

  const next = text ?? base

  if ( current.trim() === base.trim() || next.trim() === current.trim())
    return { change, state: 'undone', restore: () => {} }

  if ( !isAllowed( change, next ))
    return lock( change )

  return {
    change,
    state:   conflicts.length || text === undefined ? 'changed' : undefined,
    uploads: findMissingUploads( next, current ),
    restore: editor => updateDraft( change, published, editor, () => next )
  }

}

// ---- [ PAGES ]

async function comparePage( event: H3Event, change: ContentChange ): Promise<Comparison> {

  const { id, value } = change

  const collection = getEditableCollection( change.collection )
  const page       = value as CreatedPage | DeletedPage

  if ( !collection.hasPages )
    return lock( change )

  const isThere       = Boolean( await findById( event, collection, id, true ))
  const { isDeleted } = getPageState( change, true )

  if ( page.action === 'delete' ) {

    return {
      change,
      state:   isThere && !isDeleted ? 'undone' : undefined,
      uploads: findMissingUploads( page.sources, null ),
      restore: editor => isDeleted ? undoPage( change ) : restorePage( event, change, page, editor )
    }

  }

  if ( !isThere || isDeleted )
    return { change, state: 'undone', restore: () => {} }

  const isSame = isSamePage( id, await writeCurrentFile( change, true ), page.source, collection )

  return { change, state: isSame ? undefined : 'changed', restore: editor => deletePage({ id, collection: collection.name }, editor ) }

}

/** Undoing another address brings the one from before back. Links to it are changed again too. */

async function compareAddress( event: H3Event, change: ContentChange, { to, from = '' }: MovedAddress ): Promise<Comparison> {

  const reference  = { id: change.id, collection: change.collection }
  const collection = getEditableCollection( change.collection )
  const { newSlug, isDeleted } = getPageState( reference, true )

  if ( isDeleted || !collection.hasPages || !await findById( event, collection, change.id, true ))
    return lock( change )

  const current = newSlug ?? getSlug( change.id )

  if ( current === from )
    return { change, state: 'undone', restore: () => {} }

  const restore = async ( editor: Editor ) => {

    const problem = from === getSlug( change.id ) ? undefined : await findAddressProblem( event, { ...reference, id: getMovedId( change.id, from ) }, reference )

    if ( problem )
      throw createError({ statusCode: 409, message: problem })

    changeAddress( reference, from, editor )

  }

  return { change, restore, state: current === to ? undefined : 'changed' }

}

/** Adds a deleted page again, with its translations. */

async function restorePage( event: H3Event, { id, collection }: DocumentRef, { sources = {} }: DeletedPage, editor: Editor ) {

  const reference = { id, collection }
  const problem   = await findAddressProblem( event, reference )

  // Until the next build, nothing can tell the old page from a new one

  if ( problem )
    throw createError({ statusCode: 409, message: getPageState( reference, true ).isGone ? 'This was removed just now. Try again in a few minutes.' : problem })

  addPageDraft( reference, sources[collection]!, editor )

  for ( const translation of getPageLanguages( reference ).slice( 1 )) {

    const source = sources[translation.collection]
    const values = source === undefined ? [] : findFieldChanges({ ...translation, after: source }, getEditableCollection( translation.collection ))

    for ( const { base, field, value } of values )
      updateDraft({ ...translation, field }, base, editor, () => value )

  }

}

// ---- [ IMAGES ]

/** The file itself is all there is to bring back. Without a use, it waits in the gallery like a new upload. */

function compareImage( change: ContentChange ): Comparison {

  const path = getUploadPath( change.id )

  return { change, state: isKnown( path ) ? 'undone' : undefined, uploads: [ path ], restore: () => {} }

}

// ---- [ HELPERS ]

function lock( change: ContentChange ): Comparison {

  return { change, state: 'locked', restore: () => {} }

}

/** A page that no longer exists, or is deleted, is refused with an error. Here it is an answer. */

async function find<T>( work: Promise<T> ) {

  try {

    return await work

  }
  catch ( error ) {

    if ([ 404, 409 ].includes(( error as { statusCode?: number }).statusCode ?? 0 ))
      return undefined

    throw error

  }

}
