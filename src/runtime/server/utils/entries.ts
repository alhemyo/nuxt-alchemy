import { isText } from '../../shared/definitions'
import { isGroup, getField } from '../../shared/fields'

import type { FieldDefinition, EditableDocument } from '../../types'

/** One value of a document, with the full path to it. */

export interface Entry {
  value:      unknown
  field:      string
  definition: FieldDefinition
}

/**
 * Reads the values that a document has itself. What still comes from the main language belongs to that one, and
 * what was made from the text follows it.
 */

export function findOwnEntries( document: EditableDocument<Record<string, unknown>>, definitions: FieldDefinition[] ) {

  const { missing = [], generated = [] } = document.$alchemy ?? {}

  const isMissing = ( field: string ) => missing.some( path => field === path || field.startsWith( `${path}.` ))

  return findEntries( document, definitions ).filter(({ field }) => !isMissing( field ) && !generated.includes( field ))

}

/** Reads every value of a document that an editor can change, the ones in lists too. */

export function findEntries( document: object, definitions: FieldDefinition[] ): Entry[] {

  return definitions.flatMap( definition => {

    const value = getField( document, definition.field )

    if ( definition.kind !== 'list' )
      return [{ value, definition, field: definition.field }]

    return ( Array.isArray( value ) ? value : []).flatMap(( item: unknown, index ) => {

      const path = `${definition.field}.${isGroup( item ) ? String( item.id ) : index}`

      return ( definition.fields ?? []).map( part => ({ value: part.field ? getField( item, part.field ) : item, field: part.field ? `${path}.${part.field}` : path, definition: part }))

    })

  })

}

/** Finds the field that describes a picture, by its name: `photoAlt` for `photo`, or only `alt` beside it. */

export function findDescription( field: string, entries: Entry[] ) {

  const group = field.slice( 0, field.lastIndexOf( '.' ) + 1 )
  const names = [ `${field}Alt`, `${field}_alt`, `${group}alt` ]

  return names.map( name => entries.find( entry => entry.field === name && isText( entry.definition ))).find( Boolean )

}
