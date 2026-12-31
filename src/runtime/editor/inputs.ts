import { setField } from '../shared/fields'
import { timeZone } from './time-zone'
import { getMoment, getClockTime } from '../shared/dates'

import type { FieldValue, BlockContent, FieldDefinition } from '../types'

/** What a control holds. Only a switch can tell "off" from "not set", and only a rich text has parts. */

export type Input = FieldValue | BlockContent | undefined

/** Turns a value into what its control shows. */

export function getInput({ kind, isAsWritten }: FieldDefinition, value: FieldValue | undefined ): Input {

  // Without seconds, as the control wants it

  if ( isAsWritten )
    return String( value ?? '' ).slice( 0, 16 )

  if ( kind === 'datetime' )
    return getClockTime( String( value ), timeZone.value ) ?? ''

  return value ?? ( kind === 'switch' ? undefined : '' )

}

/**
 * Turns what a control shows back into a value.
 *
 * @returns undefined for a time that clocks skip
 */

export function readInput({ kind, isAsWritten }: FieldDefinition, input: Input ) {

  return kind === 'datetime' && !isAsWritten && input ? getMoment( String( input ), timeZone.value ) : input

}

export const SKIPPED_TIME = 'Clocks skip this time when they go forward. Choose another one.'

// ---- [ FORMS FOR SOMETHING NEW ]

/** Starts a form. A new switch is off, unless it may stay without a value. */

export function createInputs( fields: FieldDefinition[] ) {

  return Object.fromEntries( fields.map( definition => {
    const isOff = definition.kind === 'switch' && !definition.canRemove
    return [ definition.field, isOff ? false : getInput( definition, undefined ) ]
  })) as Record<string, Input>

}

/**
 * Collects the inputs of a form. Empty ones are left out, and the server decides if it needs them.
 *
 * @returns the value, and the fields with a time that clocks skip
 */

export function readInputs( fields: FieldDefinition[], inputs: Record<string, Input> ) {

  const value   = {}
  const skipped = [] as string[]

  for ( const definition of fields ) {

    const input = inputs[definition.field]
    const read  = readInput( definition, input )

    // A list of single values has one field, without a name

    if ( !definition.field )
      return { skipped, value: read }

    if ( read !== undefined )
      setField( value, definition.field, read )
    else if ( input !== undefined )
      skipped.push( definition.field )

  }

  return { value, skipped }

}

// ---- [ SOMETHING NEW, RIGHT ON THE PAGE ]

/**
 * Fills in what something new needs, so it can appear on the page and be edited there.
 *
 * @param title Goes into the first text
 * @returns undefined when a field needs a decision, such as an image or a link
 */

export function createStarters( fields: FieldDefinition[], title?: string ) {

  const value = {}

  let next = title

  for ( const definition of fields.filter( item => !item.canRemove )) {

    const starter = createStarter( definition, next )

    if ( starter === undefined )
      return undefined

    if ( definition.kind === 'text' )
      next = undefined

    setField( value, definition.field, starter )

  }

  return fields[0]?.field === '' ? undefined : value

}

function createStarter({ min, max, kind, label, options, isAsWritten }: FieldDefinition, title = label ): Input {

  const today = getClockTime( new Date().toISOString(), timeZone.value )!.slice( 0, 10 )

  switch ( kind ) {
    case 'text':
    case 'textarea': return title
    case 'number':   return Number( min ?? Math.min( 0, Number( max ?? 0 )))
    case 'switch':   return false
    case 'select':   return options?.[0]
    case 'date':     return min && today < String( min ) ? String( min ) : max && today > String( max ) ? String( max ) : today
    case 'datetime': return isAsWritten ? `${today}T12:00` : getMoment( `${today}T12:00`, timeZone.value )
    case 'markdown': return { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: title }] }] }
    default:         return undefined
  }

}
