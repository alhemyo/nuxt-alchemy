import { createMemory, getMemoryFile } from './memory'

import type { DocumentRef } from '../../types'

interface RemovedItem {
  place: string
  value: unknown
  /** Where it was. */
  index: number
  /** Id of the item behind it, which may have moved since. */
  next?: string
}

/** Undo is only offered for a moment, so a few are enough. */

const MAX_ITEMS = 50

const removed = createMemory<RemovedItem>( MAX_ITEMS, import.meta.dev ? () => getMemoryFile( 'removed' ) : undefined )

/**
 * Remembers an item that is removed from a list, so it can come back exactly as it was, including what
 * editors can't see. After a restart, the change can still be undone as a whole before it is published.
 *
 * @returns the key to bring it back with
 */

export function rememberItem( reference: DocumentRef & { field: string }, item: Omit<RemovedItem, 'place'> ) {

  return removed.add({ ...structuredClone( item ), place: getPlace( reference ) })

}

/** Finds a removed item again, for the same list only. */

export function recallItem( reference: DocumentRef & { field: string }, key: string ) {

  const item = removed.find( key )

  return item?.place === getPlace( reference ) ? structuredClone( item ) : undefined

}

function getPlace({ id, field, collection }: DocumentRef & { field: string }) {

  return JSON.stringify([ collection, id, field ])

}
