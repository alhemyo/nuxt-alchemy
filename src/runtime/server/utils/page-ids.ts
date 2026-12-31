import { posix } from 'node:path'
import { getLocations } from './locations'

import type { EditableCollection } from '../../types'

/** Numbers in front of a file's name only set an order. */

const ORDER = /^\d+\./

/**
 * Holds the addresses a page had before, at the top of its own file. Only the last part of an address can change,
 * so that is all it keeps. The oldest one comes first.
 *
 * It belongs to the main language, and counts for all of them.
 */

export const OLD_ADDRESSES = 'oldAddresses'

/**
 * Finds the id a new page gets: its collection, the start of its address, and the name of its file.
 *
 * @returns undefined when no source of the collection takes such a file
 */

export function getNewPageId({ name, sources }: Pick<EditableCollection, 'name' | 'sources'>, slug: string ) {

  const ids = sources.map( source => posix.join( name, source.prefix, `${slug}.md` ))

  return ids.find( id => getLocations( id, sources ).length )

}

/** Finds the id a page gets with another address. It stays in its folder, and in its place in the order. */

export function getMovedId( id: string, slug: string ) {

  const order = posix.basename( id ).match( ORDER )?.[0] ?? ''

  return posix.join( getFolder( id ), `${order}${slug}.md` )

}

/** Reads the address of a page from its id, the way Nuxt Content does. */

export function getPagePath( id: string ) {

  const parts = id.replace( /\.md$/, '' ).split( '/' ).slice( 1 )

  return `/${parts.map( part => part.replace( ORDER, '' ).toLowerCase().replace( /\s+/g, '-' )).join( '/' )}`

}

/** The last part of a page's address. */

export function getSlug( id: string ) {

  return posix.basename( getPagePath( id ))

}

export function getFolder( id: string ) {

  return posix.dirname( id )

}
