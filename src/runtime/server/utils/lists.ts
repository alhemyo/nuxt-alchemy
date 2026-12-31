import { randomUUID } from 'node:crypto'
import { createError } from 'h3'
import { validateValue } from './changes'
import { findFieldSchema } from './schema'
import { recallItem } from './removed-items'
import { writeDocument } from './text-changes'
import { assertKnownUpload } from './uploads'
import { getFieldKind, getFieldDefinitions } from './definitions'
import { isGroup, isValue, findItem, getField, setField } from '../../shared/fields'

import type {
  ItemRef,
  FieldValue,
  JsonSchema,
  ListChange,
  DocumentRef,
  Translation,
  FieldDefinition,
  EditableCollection
} from '../../types'

/** One place in a changed list: an item that was there, by its old position, or a new one. */

export type ListEntry = { from: number } | { value: unknown }

const ID = /^[\w-]{1,64}$/

/**
 * Gives every item in a document's lists an id, where a developer left it out or used one twice.
 *
 * The ids follow from the position, so they stay the same until the list is changed and stored.
 */

export function addItemIds<T>( document: T, { schema }: EditableCollection ) {

  for ( const list of getLists( document, getFieldDefinitions( schema ))) {

    const used = new Set<unknown>()

    for ( const [ index, item ] of list.items.entries()) {

      if ( !isGroup( item ))
        continue

      if ( typeof item.id !== 'string' || !ID.test( item.id ) || used.has( item.id ))
        item.id = createId( list.items, `item-${index + 1}` )

      used.add( item.id )

    }

  }

  return document

}

/** Tells every item where it is, so a component that only gets the item can still save to it. */

export function addItemReferences<T>( document: T, reference: ItemRef, { schema }: EditableCollection, { missing = [], original }: Translation = {}) {

  for ( const { field, items } of getLists( document, getFieldDefinitions( schema ))) {

    referToItems( items, reference, field )

    for ( const item of original ? items.filter( isGroup ) : [] ) {

      const path = `${field}.${item.id}`

      Object.assign( item.$alchemy as object, {
        missing:  missing.filter( name => name.startsWith( `${path}.` )).map( name => name.slice( path.length + 1 )),
        original: getField( original, path )
      })

    }

  }

  return document

}

export function referToItems( items: unknown[], { id, isListed, collection }: ItemRef, field: string ) {

  for ( const item of items.filter( isGroup ))
    item.$alchemy = { id, path: `${field}.${item.id}`, collection, ...isListed && { isListed } } satisfies ItemRef

  return items

}

function getLists( document: unknown, definitions: FieldDefinition[] ) {

  return definitions
    .filter( definition => definition.kind === 'list' )
    .map(({ field }) => ({ field, items: getField( document, field ) }))
    .filter(( list ): list is { field: string, items: unknown[] } => Array.isArray( list.items ))

}

/** Prefers a given id, and makes a random one when another item has it. */

function createId( items: unknown[], preferred?: string ) {

  const isFree = preferred && !items.some( item => isGroup( item ) && item.id === preferred )

  return isFree ? preferred : randomUUID().slice( 0, 8 )

}

/** Finds what the schema says about a list, and refuses anything that isn't one. */

export function getListDefinition({ schema }: EditableCollection, field: string ) {

  const definition = getFieldDefinitions( schema ).find( item => item.kind === 'list' && item.field === field )

  if ( !definition )
    throw createError({ statusCode: 400, message: 'This list can\'t be edited here.' })

  return definition

}

/**
 * Works out what a list looks like after a change, and refuses what the schema doesn't allow.
 *
 * @param items The list as it is now
 */

export function planListChange( change: ListChange, collection: EditableCollection, items: unknown[] ): ListEntry[] {

  const definition = getListDefinition( collection, change.field )

  if ( collection.main && definition.fields?.[0]?.field !== '' )
    throw createError({ statusCode: 400, message: 'Items are added, moved and removed in the main language.' })

  const entries = items.map<ListEntry>(( _, from ) => ({ from }))
  const isMore  = [ 'add', 'restore' ].includes( change.action )

  if ( isMore && items.length >= Number( definition.max ?? Infinity ))
    throw createError({ statusCode: 422, message: `This list can have at most ${definition.max} items.` })

  if ( change.action === 'add' ) {

    return [ ...entries, { value: createItem( definition, collection, items, change.value ) } ]

  }

  if ( change.action === 'restore' )
    return restoreItem( change, items, entries )

  const from  = findCurrentItem( items, change.item, change.previous )
  const moved = entries.splice( from, 1 )

  if ( change.action === 'remove' ) {

    if ( entries.length < Number( definition.min ?? 0 ))
      throw createError({ statusCode: 422, message: `This list needs at least ${definition.min} ${definition.min === 1 ? 'item' : 'items'}.` })

    return entries

  }

  if ( change.before === undefined )
    return [ ...entries, ...moved ]

  const before = findItem( items, change.before )
  const to     = entries.findIndex( entry => 'from' in entry && entry.from === before )

  if ( to === -1 )
    throw createConflict()

  return entries.toSpliced( to, 0, ...moved )

}

/** Puts a removed item back where it was. */

function restoreItem( change: ListChange & { action: 'restore' }, items: unknown[], entries: ListEntry[] ) {

  const item = recallItem( change, change.item )

  if ( !item || ( isGroup( item.value ) && findItem( items, String( item.value.id )) !== -1 ))
    throw createError({ statusCode: 409, message: 'This can\'t be undone here any more. Undo the change under Publish instead.' })

  const next = item.next === undefined ? -1 : findItem( items, item.next )

  return entries.toSpliced( next === -1 ? item.index : next, 0, { value: item.value })

}

/**
 * Checks a whole list against its schema.
 *
 * @returns a message for the editor, or undefined when the list is valid
 */

export function checkList( collection: EditableCollection, field: string, items: unknown ) {

  const { min, max, fields = [] } = getListDefinition( collection, field )

  // A translation holds only what is translated so far. The rest comes from the main language.

  const isPartial = Boolean( collection.main ) && fields[0]?.field !== ''

  if ( !Array.isArray( items ) || items.length < Number( isPartial ? 0 : min ?? 0 ) || items.length > Number( max ?? Infinity ))
    return 'This list has too few or too many items.'

  for ( const [ index, item ] of items.entries()) {

    for ( const definition of fields ) {

      const schema  = findFieldSchema( collection.schema, [ field, index, definition.field ].filter( key => key !== '' ).join( '.' ))!
      const value   = ( definition.field ? getField( item, definition.field ) : item ) ?? null
      if ( isPartial && value === null )
        continue

      const problem = validateValue( schema, definition.kind, value as FieldValue | null ).problem

      if ( problem )
        return `Item ${index + 1}, ${definition.label.toLowerCase()}: ${problem}`

    }

  }

  return undefined

}

/** Puts a planned change into effect. */

export function applyEntries( items: unknown[], entries: ListEntry[] ) {

  return entries.map( entry => 'from' in entry ? items[entry.from] : entry.value )

}

/** Finds an item, unless someone else removed it. Single values have no id, so they must be the same too. */

function findCurrentItem( items: unknown[], key: string, previous: FieldValue | undefined ) {

  const index = findItem( items, key )

  if ( index === -1 || ( !isGroup( items[index] ) && items[index] !== previous ))
    throw createConflict()

  return index

}

export function createConflict() {

  return createError({ statusCode: 409, message: 'Someone else changed this. Reload the page to see it.' })

}

/** Checks what someone typed into a form for something new. */

export function checkInput( schema: JsonSchema, typed: unknown ) {

  const kind = getFieldKind( schema )!

  // Markdown is only ever written here, from the parts the editor may use

  const given  = kind === 'markdown' ? isGroup( typed ) ? writeDocument( typed, '', true ).trim() : null : typed
  const result = validateValue( schema, kind, isValue( given ) ? given : null )

  if ( !result.problem )
    assertKnownUpload( kind, result.value )

  return result

}

/** Builds a new item from known fields only, after checking each of them. */

function createItem({ field, fields = [], canAdd }: FieldDefinition, collection: EditableCollection, items: unknown[], input: unknown ) {

  if ( !canAdd )
    throw createError({ statusCode: 400, message: 'New items need something that can\'t be edited here. Ask a developer.' })

  const isSimple = fields[0]?.field === ''
  const problems = {} as Record<string, string>
  const item     = { id: createId( items ) }

  let single: FieldValue | null = null

  for ( const definition of fields ) {

    const schema = findFieldSchema( collection.schema, isSimple ? `${field}.0` : `${field}.0.${definition.field}` )!
    const typed  = isSimple ? input : getField( input, definition.field )

    const { value, problem } = checkInput( schema, typed )

    if ( problem )
      problems[definition.field] = problem

    if ( isSimple )
      single = value
    else if ( value !== null || !schema.isOptional )
      setField( item, definition.field, value )

  }

  if ( Object.keys( problems ).length )
    throw createError({ statusCode: 422, message: 'Some fields need your attention.', data: { problems } })

  return isSimple ? single : item

}
