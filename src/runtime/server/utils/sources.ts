import { addItemIds } from './lists'
import { readStored } from './published'
import { findFieldSchema } from './schema'
import { isDeepStrictEqual } from 'node:util'
import { isGroup, findItem, getField } from '../../shared/fields'
import { readYaml, writeYamlList, writeYamlField } from './yaml'

import type { FilePath } from './yaml'
import type { ListEntry } from './lists'
import type { FieldValue, EditableCollection } from '../../types'

/**
 * Turns the ids in a path into positions, which is how the file knows them.
 *
 * @returns undefined when an item no longer exists
 */

export function getFilePath( content: unknown, field: string ): FilePath | undefined {

  const keys = field.split( '.' )

  const path = keys.map( ( key, index ) => {
    const parent = index ? getField( content, keys.slice( 0, index ).join( '.' )) : content
    return Array.isArray( parent ) ? findItem( parent, key ) : key
  })

  return path.includes( -1 ) ? undefined : path

}

/** Writes the ids of a list into the file, before a change makes the positions they came from wrong. */

export function writeItemIds( source: string, path: string[], items: unknown[] ) {

  const stored = getField( readYaml( source ), path.join( '.' )) as unknown[] | null | undefined

  return items.reduce<string | undefined>(( result, item, index ) => {

    const before = stored?.[index]

    if ( result === undefined || !isGroup( item ) || !isGroup( before ) || before.id === item.id )
      return result

    return writeYamlField( result, [ ...path, index, 'id' ], item.id as string )

  }, source )

}

/**
 * Turns a list in YAML source into another one, and changes only what differs.
 *
 * @param items The list as it is in the source, with an id for every item
 * @returns undefined when the change can't be made safely
 */

export function writeListValue( source: string, field: string, items: unknown[], target: unknown[], collection: EditableCollection ) {

  const path    = field.split( '.' )
  const entries = findEntries( items, target )
  const withIds = writeItemIds( source, path, items )

  let result = withIds === undefined ? undefined : writeYamlList( withIds, path, entries )

  for ( const [ index, entry ] of entries.entries()) {

    const before = 'from' in entry ? items[entry.from] : undefined
    const after  = target[index]

    if ( isGroup( before ) && isGroup( after ))
      result = writeDifferences( result, [ ...path, index ], before, after )

  }

  const written = result === undefined ? undefined : getField( addItemIds( readYaml( result ), collection ), field )

  return isDeepStrictEqual( written, target ) ? result : undefined

}

/** Recognises items that were there before: by id, or by value when they have none. */

function findEntries( items: unknown[], target: unknown[] ) {

  const used = new Set<number>()

  return target.map<ListEntry>( value => {

    const from = items.findIndex(( item, index ) => !used.has( index ) && ( isGroup( item ) && isGroup( value ) ? item.id === value.id : item === value ))

    if ( from === -1 )
      return { value }

    used.add( from )

    return { from }

  })

}

function writeDifferences( source: string | undefined, path: FilePath, before: Record<string, unknown>, after: Record<string, unknown> ) {

  let result = source

  for ( const key of new Set([ ...Object.keys( before ), ...Object.keys( after ) ])) {

    const value = after[key]

    if ( result === undefined || isDeepStrictEqual( before[key], value ))
      continue

    result = isGroup( value )
      ? writeDifferences( result, [ ...path, key ], isGroup( before[key] ) ? before[key] : {}, value )
      : writeYamlField( result, [ ...path, key ], value as FieldValue | null | undefined )

  }

  return result

}

/**
 * Writes any stored value of a field into YAML source.
 *
 * @param content The source as data, with an id for every item
 * @param value Null when it was removed
 * @returns undefined when the change can't be made safely
 */

export function writeStored( source: string, content: Record<string, unknown>, field: string, value: unknown, collection: EditableCollection ) {

  if ( Array.isArray( value ))
    return writeListValue( source, field, readStored( content, field, collection ) as unknown[], value, collection )

  const path   = getFilePath( content, field )
  const schema = findFieldSchema( collection.schema, field )

  return path && writeYamlField( source, path, value === null && schema?.isOptional ? undefined : value as FieldValue | null )

}
