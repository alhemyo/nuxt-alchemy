import { getField } from '../../shared/fields'
import { findOwnEntries, findDescription } from './entries'
import { isPlaceholder, findPlaceholders } from './placeholders'
import { isText, hasWords, findDefinition } from '../../shared/definitions'

import type { Entry } from './entries'
import type { PageTask, FieldDefinition, EditableDocument } from '../../types'

/** Tells what became of a page of this site, by its address. Undefined for a link that works. */

export type LinkCheck = ( address: string ) => PageTask['state']

interface TaskOptions {
  /** The Markdown text of a page. Missing for data, and for a translation that still shows the main language. */
  text?:       string
  /** The text of the main language, while this one has none. */
  original?:   string
  /** Fields to leave out when they aren't translated. */
  skipped?:    string[]
  checkLink:   LinkCheck
  definitions: FieldDefinition[]
}

/** Long enough to recognise a text by. */

const MAX_QUOTE = 120

const LINKS = /(!?)\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*<?([^)\s>]*)>?[^)]*\)/g

/** Finds everything that is left to do in one document. */

export function findDocumentTasks( document: EditableDocument<Record<string, unknown>>, { text, original, checkLink, definitions, skipped = [] }: TaskOptions ): PageTask[] {

  const { missing = [], original: source } = document.$alchemy ?? {}

  // What comes from the main language is translated, not corrected

  const own   = findOwnEntries( document, definitions )
  const tasks = own.flatMap( entry => findFieldTasks( entry, own, checkLink ))
  const empty = findEmpty( own, source )
  const texts = missing.filter( field => hasWords( findDefinition( definitions, field )) && !isPlaceholder( getField( source, field )))

  // A picture without a description in the main language gets one there first

  const translate = [
    ...texts.map( field => ({ field, words: getField( source, field ) })),
    ...original?.trim() ? [{ field: 'body', words: original }] : []
  ].filter( item => !skipped.includes( item.field ))

  return [
    ...empty.map( item => ({ kind: 'fill' as const, quote: item.definition.label, fields: [ item.field ] })),
    ...tasks,
    ...text ? findTextTasks( 'body', text, checkLink ) : [],
    ...translate.length ? [{ kind: 'translate' as const, fields: translate.map( item => item.field ), quote: getQuote( translate[0]!.words ) }] : []
  ]

}

function findFieldTasks({ field, value, definition }: Entry, entries: Entry[], checkLink: LinkCheck ): PageTask[] {

  if ( typeof value !== 'string' || !value )
    return []

  if ( definition.kind === 'markdown' )
    return findTextTasks( field, value, checkLink )

  if ( isText( definition ))
    return findUnfinished( field, value )

  if ( definition.kind === 'link' ) {
    const state = checkLink( value )
    return state ? [{ state, kind: 'link', cue: value, quote: value, fields: [ field ] }] : []
  }

  const words = definition.kind === 'image' ? findDescription( field, entries ) : undefined

  return words && !words.value ? [{ kind: 'describe', image: value, fields: [ words.field ] }] : []

}

/**
 * Finds what the schema asks for and nobody filled in. A translation waits for the main language, and the
 * description of a picture for the picture.
 */

function findEmpty( entries: Entry[], source: unknown ) {

  const descriptions = entries.filter( entry => entry.definition.kind === 'image' ).map( entry => findDescription( entry.field, entries ))

  return entries.filter( entry => isEmpty( entry.value )
    && entry.definition.canRemove === false
    && entry.definition.kind !== 'switch'
    && !descriptions.includes( entry )
    && !( source && isEmpty( getField( source, entry.field ))))

}

function isEmpty( value: unknown ) {

  return value === undefined || value === null || ( typeof value === 'string' && !value.trim())

}

// ---- [ MARKDOWN ]

function findTextTasks( field: string, source: string, checkLink: LinkCheck ): PageTask[] {

  const text  = removeCode( source )
  const links = [ ...text.matchAll( LINKS ) ].flatMap<PageTask>(([ , sign, words = '', address = '' ]) => {

    if ( sign )
      return words.trim() || !address ? [] : [{ cue: address, kind: 'describe', image: address, fields: [ field ] }]

    const state = checkLink( address )

    return state ? [{ state, cue: address, kind: 'link', quote: getQuote( words ), fields: [ field ] }] : []

  })

  // An editor's brackets are stored with a sign in front, so they aren't read as a link

  return [ ...findUnfinished( field, text.replace( LINKS, '$2' ).replace( /\\([[\]])/g, '$1' )), ...links ]

}

/** Takes out what isn't text: code, comments, and the addresses at the end of a file. */

function removeCode( text: string ) {

  return text
    .replace( /^(`{3,}|~{3,})[\s\S]*?^\1/gm, '' )
    .replace( /`[^`\n]*`/g, '' )
    .replace( /<!--[\s\S]*?-->/g, '' )
    .replace( /^ {0,3}\[[^\]]+\]:.*$/gm, '' )

}

// ---- [ WORDS ]

function findUnfinished( field: string, text: string ): PageTask[] {

  return findPlaceholders( text ).map( cue => ({ cue, kind: 'fill', quote: cue, fields: [ field ] }))

}

/** Shortens a text to its first words, without the signs of Markdown. */

function getQuote( value: unknown ): string {

  if ( Array.isArray( value ))
    return value.map( getQuote ).join( ', ' ).slice( 0, MAX_QUOTE )

  const text = removeCode( String( value ).slice( 0, MAX_QUOTE * 10 ))
    .replace( LINKS, '$2' )
    .replace( /^\s*(?:[-*+>#]+|\d+[.)]|:{2,}.*)\s*/gm, '' )
    .replace( /[*_\\]/g, '' )
    .replace( /\s+/g, ' ' )

  return text.trim().slice( 0, MAX_QUOTE )

}
