import { getStore } from './store'
import { forget, getPublishedIds, getPublishedValues } from './published'
import { findDraft, getDrafts } from './drafts'
import { isInScope } from './draft-scope'
import { collections } from '#alchemy/collections'
import { translateId, getMainCollection, getEditableCollection } from './collections'

import type { DocumentRef } from '../../types'

/**
 * Holds what happened to a page as a whole, next to the drafts and published values of its fields. It is
 * stored for the main language, and counts for all of them.
 *
 * No field of a schema can be called this.
 */

export const PAGE_FIELD = '$page'

/** A page that no build has yet, as the file it will be. */

export interface CreatedPage {
  action:   'create'
  source:   string
  /** Its translations, by collection. Only a page that came from another address starts with them. */
  sources?: Record<string, string>
}

/** A page that is still in the build. */

export interface DeletedPage {
  action:   'delete'
  /** The files as visitors saw them, by collection, to notice when someone changed them since. */
  sources?: Record<string, string>
}

/** A page that gets another address with the next publication. Until then, everything stays where it is. */

export interface MovedAddress {
  action: 'move'
  /** The last part of the new address. */
  to:     string
  /** The last part of the old one. Only the history needs it. */
  from?:  string
}

export type PageChange = CreatedPage | DeletedPage | MovedAddress

export interface PageState {
  /** The page isn't in the build yet. */
  created?:    CreatedPage
  /** Only editors see the page. */
  isDraft?:    boolean
  /** The deletion is published, but the build still has the page. */
  isGone?:     boolean
  /** An editor deleted the page, but that isn't published. Known for editors only. */
  isDeleted?:  boolean
  /** The last part of the address it gets once that is published. Known for editors only. */
  newSlug?:    string
}

/** Lists a page in all its languages, the main one first. */

export function getPageLanguages( reference: DocumentRef ): DocumentRef[] {

  const own  = getEditableCollection( reference.collection )
  const main = getMainCollection( own ) ?? own
  const id   = main === own ? reference.id : translateId( reference.id, own, main )

  if ( !id )
    return [ reference ]

  const others = collections
    .filter( item => item.main === main.name )
    .flatMap( item => {
      const translated = translateId( id, main, item )
      return translated ? [{ id: translated, collection: item.name }] : []
    })

  return [ { id, collection: main.name }, ...others ]

}

/** Finds out what happened to a page since the build, for editors or for visitors. */

export function getPageState( reference: DocumentRef, withDrafts: boolean ): PageState {

  // Only some collections let editors add and delete pages

  if ( !getEditableCollection( reference.collection ).hasPages )
    return {}

  const main      = getPageLanguages( reference )[0]!
  const draft     = withDrafts ? readPageDraft( main ) : undefined
  const published = readPublishedPage( main )
  const change    = draft?.action === 'create' ? draft : published

  return {
    created:   change?.action === 'create' ? findCreated( change, reference, main ) : undefined,
    newSlug:   draft?.action === 'move' ? draft.to : undefined,
    isGone:    change?.action === 'delete',
    isDraft:   draft?.action === 'create',
    isDeleted: draft?.action === 'delete'
  }

}

/** Translations of a new page have no file yet. They start like those of any other page, unless it had another address. */

function findCreated( page: CreatedPage, { collection }: DocumentRef, main: DocumentRef ): CreatedPage | undefined {

  const source = page.sources?.[collection]

  if ( main.collection === collection )
    return page

  return source === undefined ? undefined : { source, action: 'create' }

}

export function readPageDraft({ id, collection }: DocumentRef ) {

  return findDraft({ id, collection, field: PAGE_FIELD })?.value as PageChange | undefined

}

export function readPublishedPage( reference: DocumentRef ) {

  return getPublishedValues( reference ).find( item => item.field === PAGE_FIELD )?.value as PageChange | undefined

}

/** Drops a published page that the build has by now. */

export function forgetPage( reference: DocumentRef ) {

  const page = readPublishedPage( reference )

  if ( page?.action === 'create' )
    forget( reference, PAGE_FIELD, page )

}

/** Lists the ids of all pages in a collection that no build had when they were made. */

export function getCreatedIds( collection: string, withDrafts: boolean ): string[] {

  const own  = getEditableCollection( collection )
  const main = getMainCollection( own )

  // The main language knows about all of them

  if ( main )
    return getCreatedIds( main.name, withDrafts ).map( id => translateId( id, main, own )).filter( id => id !== undefined ).filter( id => getPageState({ id, collection }, withDrafts ).created )

  const drafts = withDrafts
    ? getStore().drafts.list({ field: PAGE_FIELD, collection }).filter( isInScope ).map( draft => draft.id )
    : []

  return [ ...new Set([ ...drafts, ...getPublishedIds( collection, PAGE_FIELD ) ]) ].filter( id => getPageState({ id, collection }, withDrafts ).created )

}

/** Collects the drafts of a page in all its languages. */

export function getPageDrafts( reference: DocumentRef ) {

  const languages = getPageLanguages( reference )

  return getDrafts().filter( draft => languages.some( item => item.id === draft.id && item.collection === draft.collection ))

}

/** Tells whether a change of a page as a whole is another address. */

export function isMove( change: unknown ): change is MovedAddress {

  return ( change as PageChange | null | undefined )?.action === 'move'

}
