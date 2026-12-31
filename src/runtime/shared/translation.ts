import { getField } from './fields'

import type { ItemRef, Translation, DocumentRef } from '../types'

type Reference = ItemRef & Translation & { generated?: string[] }

/** Reads what Alchemy attached to a document, or to an item of a list. Visitors never get it. */

export function getReference( owner: unknown ) {

  return ( owner as { $alchemy?: Reference } | null | undefined )?.$alchemy

}

const warned = new Set<string>()

/**
 * Finds what a component on the page can edit. The site's settings are changed in one place, so here they
 * are only shown.
 */

export function getSpot( owner: unknown ) {

  const reference = getReference( owner )

  if ( !reference?.isShared )
    return reference

  if ( import.meta.dev && !warned.has( reference.collection )) {

    warned.add( reference.collection )
    console.warn( `[alchemy] "${reference.collection}" is a site setting. It is shown here, and edited under "Whole site".` )

  }

  return undefined

}

/** Keeps only what a request needs to name a document. */

export function getDocumentRef({ id, collection }: DocumentRef ): DocumentRef {

  return { id, collection }

}

/** Tells whether a field shows the main language, because it isn't translated yet. */

export function isUntranslated( owner: unknown, field: string ) {

  const { missing = [] } = getReference( owner ) ?? {}

  // A whole group can be missing, such as `hero` for `hero.title`

  return missing.some( path => field === path || field.startsWith( `${path}.` ))

}

/** Tells whether nobody wrote a value, such as a description that is taken from the text. */

export function isGenerated( owner: unknown, field: string ) {

  return getReference( owner )?.generated?.includes( field ) ?? false

}

/** Reads a field in the main language. */

export function getOriginal( owner: unknown, field: string ) {

  return getField( getReference( owner )?.original, field )

}

/** Notes that a field now has a value of its own, until the page's content is loaded again. */

export function markTranslated( owner: unknown, field: string ) {

  const reference = getReference( owner )

  if ( reference?.missing )
    reference.missing = reference.missing.filter( path => path !== field )

  if ( reference?.generated )
    reference.generated = reference.generated.filter( path => path !== field )

}
