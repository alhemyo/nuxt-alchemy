import { getStore } from './store'
import { getGitHubApp } from './github'
import { getField, setField } from '../../shared/fields'
import { isDeepStrictEqual } from 'node:util'
import { matchesKind, getFieldKind } from './definitions'
import { findFieldSchema } from './schema'

import type { StoredValue } from './store'
import type { DocumentRef, EditableCollection } from '../../types'

/** Holds the whole text of a Markdown page. Nuxt Content uses the same name. */

export const TEXT_FIELD = 'body'

/** Not values of a field: the text, and what happened to the page as a whole. */

export const OTHER_FIELDS = [ TEXT_FIELD, '$page' ] as const

/** Reads a field the same way everywhere, so values from a build and from a file can be compared. */

export function readStored( document: unknown, field: string, { schema }: EditableCollection ) {

  return getField( document, field ) ?? ( getFieldKind( findFieldSchema( schema, field )) === 'list' ? [] : null )

}

/** Sets a stored value, unless the schema has changed so much since that it no longer fits. */

export function setStored( document: object, field: string, value: unknown, { schema }: EditableCollection ) {

  const property = findFieldSchema( schema, field )
  const kind     = getFieldKind( property )

  // Null means the value was removed. A wrong type would break calculations on the page.

  const isRemoved = value === null && Boolean( property?.isOptional || property?.isNullable )

  if ( kind && ( isRemoved || matchesKind( kind, value )))
    setField( document, field, value )

}

/**
 * Finds what was published since the build. Visitors ask for this too, so a problem with the database
 * must not take the site down.
 */

export function getPublishedValues( reference: DocumentRef ) {

  // Pages made during a build must hold what is in the files

  if ( import.meta.prerender || !getGitHubApp())
    return []

  try {

    return readPublishedValues( reference )

  }
  catch ( error ) {

    console.error( `[alchemy] Could not read what was published: ${( error as Error ).message}` )
    return []

  }

}

/** Finds the documents where something was published since the build. The same rules apply. */

export function getPublishedIds( collection: string, field: string ) {

  if ( import.meta.prerender || !getGitHubApp())
    return []

  try {

    return getStore().published.list({ field, collection }).map( value => value.id )

  }
  catch ( error ) {

    console.error( `[alchemy] Could not read what was published: ${( error as Error ).message}` )
    return []

  }

}

export function readPublishedValues({ id, collection }: DocumentRef ) {

  return getStore().published.list({ id, collection })

}

/**
 * Puts values that were published since the build into a document.
 *
 * Once a build has the value itself, or a newer one from a developer, the stored one is dropped.
 *
 * @param isInBuild False for a translation whose file is newer than the build
 */

export function applyPublished( document: object, values: StoredValue[], reference: DocumentRef, collection: EditableCollection, isInBuild: boolean ) {

  for ( const { field, value, superseded } of values.filter( item => !( OTHER_FIELDS as readonly string[] ).includes( item.field ))) {

    const current = readStored( document, field, collection )

    if ( isInBuild && !superseded.some( old => isDeepStrictEqual( old, current )))
      forget( reference, field, value )
    else
      setStored( document, field, value, collection )

  }

}

/** Drops a value the build has caught up with, unless something else was published just now. */

export function forget({ id, collection }: DocumentRef, field: string, value: unknown ) {

  getStore().published.remove({ id, field, value, collection })

}
