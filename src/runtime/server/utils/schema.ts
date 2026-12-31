import { Ajv } from 'ajv'
import { LINK_HELP, isSafeLink } from '../../shared/links'
import { isMoment, isTimeZone, isLocalTime, isCalendarDate } from '../../shared/dates'

import type { ErrorObject } from 'ajv'
import type { FieldKind, FieldValue, JsonSchema } from '../../types'

const ajv = new Ajv({ strict: false, validateFormats: false })

/** What an address may start with, unless the schema says otherwise. Others, such as `javascript:`, can run code. */

const SAFE_PROTOCOLS = /^(https?|mailto|tel)$/

/**
 * Finds the schema of one field by its path. Inside a list, the path names an item: `faq.k3x9.question`.
 *
 * @returns undefined when the field is not part of the schema, or can't be reached by editors
 */

export function findFieldSchema( root: JsonSchema, field: string ) {

  let schema   = followReference( root, root )
  let isItem   = false
  let isInList = false

  for ( const key of field.split( '.' )) {

    if ( schema?.type === 'array' ) {

      // Lists inside lists can't be edited

      schema   = isInList ? undefined : resolveSchema( schema.items, root )
      isItem   = true
      isInList = true

      continue

    }

    // Changing an item's id would make it another item

    schema = isItem && key === 'id' ? undefined : getProperty( schema, key, root )
    isItem = false

  }

  return schema

}

/** Finds the schema of a field in a group, and whether the field can be left out. */

export function getProperty( group: JsonSchema | undefined, key: string, root: JsonSchema ) {

  const properties = group?.properties ?? {}

  // Own properties only, so `constructor` or `__proto__` never match

  const schema = Object.hasOwn( properties, key ) ? resolveSchema( properties[key], root ) : undefined

  return schema && { ...schema, isOptional: !group?.required?.includes( key ) }

}

/** Follows references and takes null out of the type, so `nullable()` fields look like any other. */

export function resolveSchema( schema: JsonSchema | undefined, root: JsonSchema ): JsonSchema | undefined {

  const resolved = followReference( schema, root )

  if ( !resolved )
    return undefined

  const { anyOf, ...outer } = resolved

  // Written as a choice between the type and null, or as a list of types

  if ( anyOf?.length === 2 && anyOf.some( option => option.type === 'null' )) {

    const inner = followReference( anyOf.find( option => option.type !== 'null' ), root )

    return { ...inner, ...outer, isNullable: true }

  }

  if ( Array.isArray( resolved.type ) && resolved.type.length === 2 && resolved.type.includes( 'null' )) {

    return {
      ...resolved,
      type:       resolved.type.find( type => type !== 'null' ),
      isNullable: true,
      ...resolved.enum && { enum: resolved.enum.filter( option => option !== null ) }
    }

  }

  return resolved

}

export function followReference( schema: JsonSchema | undefined, root: JsonSchema ) {

  const name = schema?.$ref?.match( /^#\/(?:definitions|\$defs)\/(.+)$/ )?.[1]

  return name ? ( root.definitions ?? root.$defs )?.[name] : schema

}

/**
 * Checks a value against its field's schema.
 *
 * @returns a message for the editor, or undefined when the value is valid
 */

export function checkValue( schema: JsonSchema, kind: FieldKind, value: FieldValue ) {

  if ( kind === 'date' )
    return checkDate( schema, value )

  if ( kind === 'datetime' && ( typeof value !== 'string' || !( schema.isLocal ? isLocalTime( value ) : isMoment( value ))))
    return 'Choose a valid date and time.'

  if ( kind === 'timezone' && ( typeof value !== 'string' || !isTimeZone( value )))
    return 'Choose a time zone from the list.'

  if ( kind === 'link' && value !== '' && !isSafeLink( value ))
    return LINK_HELP

  if ( schema.format === 'uri' && !isAddress( schema, value ))
    return 'Enter a full address, such as https://example.com.'

  const validate = ajv.compile( schema )
  const isValid  = validate( value )

  // Ajv would otherwise keep every schema it has seen

  ajv.removeSchema( schema )

  return isValid ? undefined : describeError( validate.errors?.[0] )

}

/** Checks an address by the rules of `z.url()`, which the converted schema doesn't enforce itself. */

function isAddress({ protocol, hostname }: JsonSchema, value: FieldValue ) {

  if ( typeof value !== 'string' || !URL.canParse( value ))
    return false

  const url       = new URL( value )
  const protocols = protocol ? new RegExp( ...protocol ) : SAFE_PROTOCOLS

  return protocols.test( url.protocol.slice( 0, -1 )) && ( !hostname || new RegExp( ...hostname ).test( url.hostname ))

}

function checkDate({ minDate, maxDate }: JsonSchema, value: FieldValue ) {

  if ( typeof value !== 'string' || !isCalendarDate( value ))
    return 'Choose a valid date.'

  // Dates written this way sort the same as text

  if ( minDate && value < minDate )
    return `Choose ${minDate} or a later date.`

  if ( maxDate && value > maxDate )
    return `Choose ${maxDate} or an earlier date.`

  return undefined

}

/** Turns a schema error into something a site owner understands. */

function describeError( error: ErrorObject | undefined ) {

  const limit = error?.params.limit

  switch ( error?.keyword ) {
    case 'enum':             return 'Choose one of the options.'
    case 'type':             return describeType( error.params.type )
    case 'pattern':          return 'This text does not have the expected format.'
    case 'minimum':          return `Too low. Use ${limit} or more.`
    case 'maximum':          return `Too high. Use ${limit} or less.`
    case 'maxLength':        return `Too long. Use at most ${limit} characters.`
    case 'minLength':        return limit === 1 ? 'This text can\'t be empty.' : `Too short. Use at least ${limit} characters.`
    case 'multipleOf':       return `Use a multiple of ${error.params.multipleOf}.`
    case 'exclusiveMinimum': return `Too low. Use more than ${limit}.`
    case 'exclusiveMaximum': return `Too high. Use less than ${limit}.`
    default:                 return 'This value is not valid here.'
  }

}

function describeType( type: string ) {

  switch ( type ) {
    case 'number':  return 'Enter a number.'
    case 'integer': return 'Enter a whole number.'
    default:        return 'This value is not valid here.'
  }

}
