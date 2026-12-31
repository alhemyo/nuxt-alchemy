import { getStore } from './store'
import { getFieldKind } from './definitions'
import { hasOwnSeo } from './page-seo'
import { isInScope } from './draft-scope'
import { SEO_WORDS } from '../../shared/seo'
import { getProperty, resolveSchema, followReference } from './schema'
import { isGroup, findItem, getField, setField } from '../../shared/fields'

import type { DocumentRef, JsonSchema, EditableCollection } from '../../types'

/**
 * Fills what a translation misses with the main language, so every page is complete.
 *
 * The main language decides which items a list has, and in which order. Items belong together by id. A
 * list of single values has no ids, so it is translated as a whole.
 *
 * @param original The same document in the main language
 * @returns the paths of all fields that were filled
 */

export function fillMissing( document: object, original: object, collection: EditableCollection ) {

  const { schema } = collection

  const missing = [] as string[]

  fillGroup( followReference( schema, schema ), [] )

  return missing

  function fillGroup( group: JsonSchema | undefined, path: string[] ) {

    for ( const key of Object.keys( group?.properties ?? {})) {

      const property = getProperty( group, key, schema )
      const item     = property?.type === 'array' ? resolveSchema( property.items, schema ) : undefined
      const keys     = [ ...path, key ]
      const field    = keys.join( '.' )
      const source   = getField( original, field ) ?? null
      const current  = getField( document, field ) ?? null

      // An item's id connects it to the original. It is no text to translate.

      if ( key === 'id' && path.length )
        continue

      // What search engines get comes from the page itself, which is better than words in another language

      if ( SEO_WORDS.includes( field ) && hasOwnSeo( collection ))
        continue

      if ( item?.properties )
        fillItems( item, source, current, keys )
      else if ( property?.properties && source !== null )
        fillGroup( property, keys )
      else if ( source !== null && current === null )
        fill( field, source )

    }

  }

  function fillItems( item: JsonSchema, source: unknown, current: unknown, path: string[] ) {

    const own    = Array.isArray( current ) ? current.filter( isGroup ) : []
    const ids    = Array.isArray( source ) ? source.filter( isGroup ).map(({ id }) => String( id )) : []
    const merged = ids.map( id => own.find( translated => translated.id === id ) ?? { id })

    if ( source === null && current === null )
      return

    setField( document, path.join( '.' ), merged )

    for ( const id of ids )
      fillGroup( item, [ ...path, id ])

  }

  function fill( field: string, value: unknown ) {

    setField( document, field, structuredClone( value ))
    missing.push( field )

  }

}

/**
 * Starts a translation that has no file yet, from what isn't text, such as the page's address.
 *
 * @param isUntouched Whether nothing is translated yet. Otherwise, switches and defaults are what Nuxt
 * Content will make of them once the file exists.
 */

export function startTranslation( original: object, { schema }: EditableCollection, isUntouched: boolean ) {

  const root   = followReference( schema, schema )
  const fields = Object.keys( root?.properties ?? {})
  const result = Object.fromEntries( Object.entries( original ).filter(([ key ]) => !fields.includes( key )))

  for ( const key of isUntouched ? [] : fields ) {

    const property = getProperty( root, key, schema )
    const isOff    = getFieldKind( property ) === 'switch' && !property?.isOptional && !property?.isNullable
    const value    = property?.default ?? ( isOff ? false : undefined )

    if ( value !== undefined )
      result[key] = structuredClone( value )

  }

  return result

}

/**
 * Starts the translation of one item, when a field of it is saved for the first time.
 *
 * @param list The translated items so far
 * @param path Path inside the list, starting with the item: `k3x9.question`
 */

export function startItem( list: unknown[], path: string ) {

  const id = path.split( '.' )[0]!

  return findItem( list, id ) === -1 ? [ ...list, { id } ] : list

}

/** Keeps only the fields of the schema, for editors to translate from. */

export function pickFields( document: object, collection: EditableCollection ) {

  const fields = followReference( collection.schema, collection.schema )?.properties ?? {}

  return Object.fromEntries( Object.entries( document ).filter(([ key ]) => Object.hasOwn( fields, key ) && !( key === 'seo' && hasOwnSeo( collection ))))

}

export function hasDrafts({ id, collection }: DocumentRef ) {

  return getStore().drafts.list({ id, collection }).some( isInScope )

}
