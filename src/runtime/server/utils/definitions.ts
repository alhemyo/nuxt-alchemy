import { getProperty, resolveSchema, followReference } from './schema'

import type { FieldKind, JsonSchema, FieldDefinition } from '../../types'

/**
 * Decides which control a field gets.
 *
 * @returns undefined for types that can't be edited yet
 */

export function getFieldKind( schema: JsonSchema | undefined ): FieldKind | undefined {

  switch ( schema?.type ) {
    case 'number':
    case 'integer': return 'number'
    case 'array':   return 'list'
    case 'boolean': return 'switch'
    case 'string':  return getTextKind( schema )
    default:        return undefined
  }

}

/** What a project can make of a text with `.meta({ editor: '…' })`. */

const TEXT_KINDS = [ 'file', 'link', 'image', 'textarea', 'markdown', 'timezone' ] as const

function getTextKind( schema: JsonSchema ) {

  if ( schema.enum )
    return 'select'

  if ( schema.format === 'date' )
    return 'date'

  if ( schema.format === 'date-time' )
    return 'datetime'

  return TEXT_KINDS.find( kind => kind === schema.editor ) ?? 'text'

}

/** Tells whether a value has the type its control produces. */

export function matchesKind( kind: FieldKind, value: unknown ) {

  switch ( kind ) {
    case 'list':   return Array.isArray( value )
    case 'number': return typeof value === 'number'
    case 'switch': return typeof value === 'boolean'
    default:       return typeof value === 'string'
  }

}

// Schemas never change while the server runs

const known = new WeakMap<JsonSchema, FieldDefinition[]>()

/** Describes every editable field of a collection, in the order of its schema. */

export function getFieldDefinitions( root: JsonSchema ) {

  const definitions = known.get( root ) ?? describeFields( followReference( root, root ), root )

  known.set( root, definitions )

  return definitions

}

/**
 * Finds the list a path leads into, such as `faq` for `faq.k3x9.question`.
 *
 * @returns undefined for a field outside of lists
 */

export function findList( definitions: FieldDefinition[], field: string ) {

  return definitions.find( definition => definition.kind === 'list' && field.startsWith( `${definition.field}.` ))

}

function describeFields( schema: JsonSchema | undefined, root: JsonSchema, path: string[] = [], isInList = false ): FieldDefinition[] {

  return Object.keys( schema?.properties ?? {}).flatMap( key => {

    const property = getProperty( schema, key, root )
    const kind     = getFieldKind( property )
    const keys     = [ ...path, key ]

    // Alchemy manages the id of an item itself

    if ( !property || ( isInList && keys.length === 1 && key === 'id' ))
      return []

    if ( kind === 'list' )
      return isInList ? [] : describeList( keys, property, root )

    return kind ? [ describeField( kind, keys, property ) ] : describeFields( property, root, keys, isInList )

  })

}

function describeList( keys: string[], schema: JsonSchema, root: JsonSchema ): FieldDefinition[] {

  const item   = resolveSchema( schema.items, root )
  const kind   = getFieldKind( item )
  const fields = kind && kind !== 'list' ? [ describeField( kind, [], item!, schema.title ?? describeKeys( keys )) ] : describeFields( item, root, [], true )

  if ( !fields.length )
    return []

  return [{
    ...describeField( 'list', keys, schema ),
    min:       schema.minItems,
    max:       schema.maxItems,
    canAdd:    Boolean( kind ) || canFill( item, root, fields ),
    canRemove: false,
    fields
  }]

}

/** Tells whether the editor can provide everything a new item needs. */

function canFill( schema: JsonSchema | undefined, root: JsonSchema, fields: FieldDefinition[], path: string[] = [] ): boolean {

  return ( schema?.required ?? []).every( key => {

    const property = getProperty( schema, key, root )
    const keys     = [ ...path, key ]
    const field    = keys.join( '.' )

    if ( field === 'id' || property?.isNullable || fields.some( definition => definition.field === field ))
      return true

    return Boolean( property?.properties ) && canFill( property, root, fields, keys )

  })

}

/** What a new page needs before it can exist. */

export interface NewPage {
  /** Asked for in the form, the title first. */
  fields:     FieldDefinition[]
  /** Written without asking: lists that may be empty, and values that may be null. */
  empty:      Record<string, null | []>
  /** Needed, but nothing the form can ask for. */
  unfillable: string[]
}

const TITLE: FieldDefinition = { kind: 'text', field: 'title', label: 'Title' }

/** Works out what to ask for a new page. What is optional, or has a default, can wait. */

export function describeNewPage( root: JsonSchema ): NewPage {

  const definitions = getFieldDefinitions( root )
  const result      = { fields: [], empty: {}, unfillable: [] } as NewPage

  addRequired( followReference( root, root ), [] )

  // Every page has one, also when the schema doesn't mention it

  const title = definitions.find( item => item.field === 'title' ) ?? TITLE

  return { ...result, fields: [ title, ...result.fields.filter( item => item.field !== 'title' ) ] }

  function addRequired( group: JsonSchema | undefined, path: string[] ) {

    for ( const key of group?.required ?? [] ) {

      const property   = getProperty( group, key, root )
      const keys       = [ ...path, key ]
      const field      = keys.join( '.' )
      const definition = definitions.find( item => item.field === field )

      if ( property?.isNullable )
        result.empty[field] = null
      else if ( property?.type === 'array' && !property.minItems )
        result.empty[field] = []
      else if ( definition && definition.kind !== 'list' )
        result.fields.push( definition )
      else if ( property?.properties )
        addRequired( property, keys )
      else
        result.unfillable.push( field )

    }

  }

}

function describeField( kind: FieldKind, keys: string[], schema: JsonSchema, label = describeKeys( keys )): FieldDefinition {

  return {
    kind,
    field:     keys.join( '.' ),
    label:     schema.title ?? label,
    help:      schema.description,
    min:       getLimit( schema.minimum ) ?? schema.minDate,
    max:       getLimit( schema.maximum ) ?? schema.maxDate,
    step:      schema.multipleOf ?? ( schema.type === 'integer' ? 1 : undefined ),
    options:   schema.enum,
    labels:    schema.enum && schema.options,
    canRemove: Boolean( schema.isOptional || schema.isNullable ),
    ...schema.isLocal && { isAsWritten: true },
    ...schema.isForSharing && { isForSharing: true }
  }

}

/** Zod gives every whole number the largest safe limits, which mean nothing to a person. */

function getLimit( limit: number | undefined ) {

  return limit !== undefined && Math.abs( limit ) < Number.MAX_SAFE_INTEGER ? limit : undefined

}

/** Turns `hero.openingDay` into "Hero, opening day". */

function describeKeys( keys: string[] ) {

  const text = keys
    .map( key => key.replace( /([a-z\d])([A-Z])/g, '$1 $2' ).replace( /[_-]+/g, ' ' ).toLowerCase())
    .join( ', ' )

  return text.charAt( 0 ).toUpperCase() + text.slice( 1 )

}
