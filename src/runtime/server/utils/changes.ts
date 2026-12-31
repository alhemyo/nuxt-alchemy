import { isValue } from '../../shared/fields'
import { createError } from 'h3'
import { completeLink } from '../../shared/links'
import { getFieldKind } from './definitions'
import { assertKnownUpload } from './uploads'
import { getEditableCollection } from './collections'
import { cleanText, cleanLongText } from './text'
import { MAX_MESSAGE_LENGTH } from '../../shared/messages'
import { checkValue, findFieldSchema } from './schema'

import type { DraftRef } from './draft-scope'

import type {
  TextEdit,
  FieldKind,
  FieldValue,
  JsonSchema,
  ListChange,
  FieldChange,
  PublishRequest
} from '../../types'

/** Compares with what the editor saw. A page shows a default, or a switch that is off, for a missing value. */

export function isAsSeen( schema: JsonSchema, current: unknown, previous: unknown ) {

  return current === previous || ( current === null && [ null, false, schema.default ].includes( previous as null ))

}

/** Refuses a request body that misses something, or holds more than any field needs. */

export function assertStrings<K extends string>( body: unknown, keys: K[] ): asserts body is Record<K, string> {

  const values = getValues( body )

  if ( !keys.every( key => typeof values[key] === 'string' && isValue( values[key] )))
    throw createError({ statusCode: 400, message: 'The change is incomplete.' })

}

export function assertChange( body: unknown ): asserts body is FieldChange {

  assertStrings( body, [ 'id', 'field', 'collection' ])

  const { value, previous } = getValues( body )

  if ( ![ value, previous ].every( item => item === null || isValue( item )))
    throw createError({ statusCode: 400, message: 'The change is incomplete.' })

}

function getValues( body: unknown ) {

  return ( typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>

}

/** Refuses a change to a list that misses something. The value of a new item is checked later. */

export function assertListChange( body: unknown ): asserts body is ListChange {

  assertStrings( body, [ 'id', 'field', 'action', 'collection' ])

  const { item, action, before, previous } = getValues( body )

  const isKey      = typeof item === 'string' || action === 'add'
  const isComplete = [ before, previous ].every( value => value === undefined || isValue( value ))

  if ( ![ 'add', 'move', 'remove', 'restore' ].includes( action as string ) || !isKey || !isComplete )
    throw createError({ statusCode: 400, message: 'The change is incomplete.' })

}

// Far more than a long article, and little enough to check quickly. The editor's form of a text is much
// longer than its Markdown.

const MAX_TEXT_SIZE = 1_000_000

/** Refuses a change to a text that misses something. What it says is checked later. */

export function assertTextEdit( body: unknown ): asserts body is TextEdit {

  assertStrings( body, [ 'id', 'field', 'version', 'collection' ])

  const { content } = getValues( body )

  if ( typeof content !== 'object' || JSON.stringify( content ).length > MAX_TEXT_SIZE )
    throw createError({ statusCode: 400, message: 'The change is incomplete, or too long.' })

}

/** Refuses a list of drafts that misses something. */

export function assertDraftRefs( body: unknown ): asserts body is { drafts: DraftRef[] } {

  const { drafts } = getValues( body )

  if ( !Array.isArray( drafts ))
    throw createError({ statusCode: 400, message: 'The change is incomplete.' })

  for ( const draft of drafts )
    assertStrings( draft, [ 'id', 'field', 'collection' ])

}

/** Refuses decisions about two versions of a draft that miss something. */

export function assertChoices( choices: unknown ): asserts choices is Omit<PublishRequest, 'updatedAt'>[] {

  assertDraftRefs({ drafts: choices })

  if ( !( choices as unknown[] ).every( item => [ undefined, 'mine', 'theirs' ].includes( getValues( item ).choice as undefined )))
    throw createError({ statusCode: 400, message: 'The change is incomplete.' })

}

/** Refuses a list of drafts to publish that is empty or names one twice, and one without a message. */

export function assertPublishRequests( body: unknown ): asserts body is { drafts: PublishRequest[], message: string } {

  const { drafts, message } = getValues( body )

  if ( !Array.isArray( drafts ) || !drafts.length )
    throw createError({ statusCode: 400, message: 'There is nothing to publish.' })

  if ( typeof message !== 'string' || !message.trim() || message.length > MAX_MESSAGE_LENGTH )
    throw createError({ statusCode: 400, message: `Say what you changed, in at most ${MAX_MESSAGE_LENGTH} characters.` })

  for ( const draft of drafts ) {

    assertStrings( draft, [ 'id', 'field', 'collection' ])

    const { choice, updatedAt } = getValues( draft )

    if ( typeof updatedAt !== 'number' || ![ undefined, 'mine', 'theirs' ].includes( choice as undefined ))
      throw createError({ statusCode: 400, message: 'The change is incomplete.' })

  }

  const names = drafts.map(({ id, field, collection }: PublishRequest ) => `${collection} ${id} ${field}` )

  if ( new Set( names ).size !== names.length )
    throw createError({ statusCode: 400, message: 'The change is incomplete.' })

}

/**
 * Cleans a value and checks it against the schema.
 *
 * @returns the value to store, with the collection and schema it belongs to
 */

export function validateChange( change: FieldChange ) {

  const collection = getEditableCollection( change.collection )
  const schema     = findFieldSchema( collection.schema, change.field )
  const kind       = getFieldKind( schema )

  if ( !schema || !kind || kind === 'list' )
    throw createError({ statusCode: 400, message: 'This field can\'t be edited here.' })

  const { value, problem } = validateValue( schema, kind, change.value )

  if ( problem )
    throw createError({ statusCode: 422, message: problem })

  assertKnownUpload( kind, value )

  return { kind, value, schema, collection }

}

/**
 * Cleans one value and checks it. Emptying a field that may be left out removes its value.
 *
 * @returns the value to store, and a message for the editor when it isn't valid
 */

export function validateValue( schema: JsonSchema, kind: FieldKind, input: FieldValue | null ) {

  const canRemove = Boolean( schema.isOptional || schema.isNullable )
  const cleaned   = input === null ? null : cleanValue( kind, input )
  const value     = cleaned === '' && canRemove ? null : cleaned

  if ( value === null )
    return { value, problem: canRemove ? undefined : 'This needs a value.' }

  return { value, problem: checkValue( schema, kind, value ) }

}

/** Tidies text only. Anything else is either valid or refused, never guessed. */

function cleanValue( kind: FieldKind, value: FieldValue ) {

  if ( typeof value !== 'string' )
    return value

  switch ( kind ) {
    case 'link':     return completeLink( cleanText( value ))
    case 'text':     return cleanText( value )
    case 'textarea': return cleanLongText( value )
    default:         return value
  }

}
