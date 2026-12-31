import { watchEffect, onScopeDispose, shallowReactive } from 'vue'

import type { ItemRef, DocumentRef } from '../types'

interface ShownFields extends DocumentRef {
  fields: string[]
}

/** Which fields the page shows, by component. Stays empty for visitors, whose documents have no reference. */

export const shownFields = shallowReactive( new Map<symbol, ShownFields>())

/** The documents the page is about, by component. Others are only shown on it. */

export const ownDocuments = shallowReactive( new Map<symbol, DocumentRef>())

/**
 * Notes that a component shows some fields, for as long as it is there. An entry of a list, such as one
 * article in the news, belongs to a page of its own.
 */

export function trackShown( getReference: () => ItemRef | undefined, getFields: () => string[] ) {

  if ( import.meta.server )
    return

  const key = Symbol( 'shown' )

  watchEffect(() => {

    const { id, isListed, collection } = getReference() ?? {}

    if ( id && collection && !isListed )
      shownFields.set( key, { id, collection, fields: getFields() })
    else
      shownFields.delete( key )

  })

  onScopeDispose(() => shownFields.delete( key ))

}

/** Notes which document a page is about, for as long as the page is there. */

export function trackOwn( getReference: () => DocumentRef | undefined ) {

  if ( import.meta.server )
    return

  const key = Symbol( 'own' )

  watchEffect(() => {

    const { id, collection } = getReference() ?? {}

    if ( id && collection )
      ownDocuments.set( key, { id, collection })
    else
      ownDocuments.delete( key )

  })

  onScopeDispose(() => ownDocuments.delete( key ))

}
