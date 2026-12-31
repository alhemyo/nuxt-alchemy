/// <reference path="../../virtual.d.ts" />

import { isInUse } from './document'
import { collections } from '#alchemy/collections'
import { queryCollection } from '@nuxt/content/server'
import { getPath, getEditableCollection } from './collections'
import { getOldAddresses, readOldAddresses } from './old-addresses'
import { getSlug, getFolder, getMovedId, OLD_ADDRESSES } from './page-ids'
import { getPageState, getCreatedIds, getPageLanguages } from './page-state'

import type { H3Event } from 'h3'
import type { Collections } from '@nuxt/content'
import type { DocumentRef, EditableCollection } from '../../types'

/** A page that had other addresses before. */

export interface MovedPage extends DocumentRef {
  /** The last part of each address. */
  slugs: string[]
}

// A build never changes, so its pages are read once

const built = new Map<string, Promise<MovedPage[]>>()

function findBuilt( event: H3Event, collection: string ) {

  const known = import.meta.dev ? undefined : built.get( collection )

  if ( known )
    return known

  const pages = queryBuilt( event, collection )

  built.set( collection, pages )

  // What failed is tried again the next time

  pages.catch(() => built.delete( collection ))

  return pages

}

async function queryBuilt( event: H3Event, collection: string ) {

  const rows = await queryCollection( event, collection as keyof Collections )
    .select( 'id' as never, 'meta' as never )
    .where( 'meta' as never, 'LIKE', `%${OLD_ADDRESSES}%` )
    .all() as unknown as { id: string, meta: Record<string, unknown> | null }[]

  return rows.map(({ id, meta }) => ({ id, collection, slugs: getOldAddresses( meta ) }))

}

/**
 * Lists the pages of a collection that had other addresses before, as they are now.
 *
 * @param collection The one of the main language
 */

export async function findMovedPages( event: H3Event, { name }: EditableCollection, withDrafts: boolean ): Promise<MovedPage[]> {

  const created = getCreatedIds( name, withDrafts ).map( id => ({ id, collection: name, slugs: readOldAddresses( id, getPageState({ id, collection: name }, withDrafts ).created!.source ) }))
  const known   = new Set( created.map( page => page.id ))
  const current = ( await findBuilt( event, name )).filter( page => !known.has( page.id ) && isInUse( page, withDrafts ))

  return [ ...current, ...created ].filter( page => page.slugs.length )

}

/** Finds where pages were before, by address without a language. */

export async function findOldPaths( event: H3Event, withDrafts: boolean ) {

  const mains = collections.filter( item => item.hasPages && !item.main )
  const pages = await Promise.all( mains.map( item => findMovedPages( event, item, withDrafts )))

  return new Map( pages.flat().flatMap( page => page.slugs.map( slug => [ getPath({ ...page, id: getMovedId( page.id, slug ) }), page ] as const )))

}

/** Follows a page to its newest address. One that never moved, or no longer exists, stays as it is. */

export async function followPage( event: H3Event, reference: DocumentRef ): Promise<DocumentRef> {

  const [ main ] = getPageLanguages( reference )
  const moved    = await findMovedPages( event, getEditableCollection( main!.collection ), true )
  const page     = moved.find( item => item.slugs.includes( getSlug( main!.id )) && getFolder( item.id ) === getFolder( main!.id ))

  return page && getPageLanguages( page ).find( item => item.collection === reference.collection ) || reference

}
