import { AsyncLocalStorage } from 'node:async_hooks'

import type { DocumentRef } from '../../types'

export type DraftRef = DocumentRef & { field: string }

const scope = new AsyncLocalStorage<Set<string>>()

/**
 * Runs something as if there were only these drafts, to see what the site will be like once they are published.
 * Only for reading. Requests that run at the same time don't notice.
 */

export function runWithDrafts<T>( drafts: DraftRef[], run: () => Promise<T> ) {

  return scope.run( new Set( drafts.map( getKey )), run )

}

/** Tells whether a draft counts now. Usually all of them do. */

export function isInScope( draft: DraftRef ) {

  return scope.getStore()?.has( getKey( draft )) ?? true

}

function getKey({ id, field, collection }: DraftRef ) {

  return JSON.stringify([ collection, id, field ])

}
