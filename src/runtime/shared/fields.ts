import type { FieldValue } from '../types'

// A long article fits several times

const MAX_LENGTH = 100_000

/** Tells whether something is a single value a field can hold, of a reasonable size. */

export function isValue( value: unknown ): value is FieldValue {

  switch ( typeof value ) {
    case 'string':  return value.length <= MAX_LENGTH
    case 'number':  return Number.isFinite( value )
    case 'boolean': return true
    default:        return false
  }

}

export function isGroup( value: unknown ): value is Record<string, unknown> {

  return typeof value === 'object' && value !== null && !Array.isArray( value )

}

/**
 * Finds an item in a list: by its id, or by its position in a list of single values.
 *
 * @returns -1 when the item is not in the list
 */

export function findItem( list: unknown[], key: string ) {

  const position = /^\d+$/.test( key ) ? Number( key ) : -1

  if ( position in list && !isGroup( list[position] ))
    return position

  return list.findIndex( item => isGroup( item ) && item.id === key )

}

/**
 * Reads a value from a document by its path. A list is followed by an item's id: `faq.k3x9.question`.
 *
 * @returns undefined when any part of the path is missing
 */

export function getField( document: unknown, field: string ) {

  return field.split( '.' ).reduce<unknown>(( value, key ) => {

    if ( Array.isArray( value ))
      return value[findItem( value, key )]

    return isGroup( value ) && Object.hasOwn( value, key ) ? value[key] : undefined

  }, document )

}

/**
 * Sets a value in a document by its path, and adds the groups around it when they are missing. It never
 * adds items to a list.
 *
 * @param value Undefined removes the field
 */

export function setField( document: object, field: string, value: unknown ) {

  const keys = field.split( '.' )
  const last = keys.pop()!

  let parent: unknown = document

  for ( const key of keys ) {

    if ( isGroup( parent ) && ( !Object.hasOwn( parent, key ) || parent[key] === null ))
      parent[key] = {}

    parent = getField( parent, key )

  }

  if ( Array.isArray( parent ) && findItem( parent, last ) !== -1 )
    parent[findItem( parent, last )] = value
  else if ( isGroup( parent ) && value === undefined )
    delete parent[last]
  else if ( isGroup( parent ))
    parent[last] = value

}
