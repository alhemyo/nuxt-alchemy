import { CODE_BLOCK } from '../../shared/code'
import { findBlocks } from './markdown'
import { findOwnEntries } from './entries'
import { isText } from '../../shared/definitions'

import type { FoundPlace, BlockContent, FieldDefinition, EditableDocument } from '../../types'

interface FindOptions {
  /** The Markdown text of a page, when it has its own. */
  text?:       string
  definitions: FieldDefinition[]
}

/** How much is shown around the words. A row has room for about twice as much. */

const BEFORE = 24
const AFTER  = 90

/** Stands for a picture, or a part of a developer, inside a text. The editor counts it as one character too. */

const GAP = '\ufffc'

/** Signs that a text may have in a nicer form than the one on the keyboard. */

const VARIANTS: Record<string, string> = {
  '\'': '[\'‘’‚]',
  '"':  '["“”„«»]',
  '-':  '[-‐‑–—]'
}

/** Prepares a search for words as someone types them, whatever the capitals, spaces and quotes in the text. */

export function createPattern( words: string ) {

  const source = words.trim().split( /\s+/ ).map( word => [ ...word.normalize() ]
    .map( sign => VARIANTS[sign] ?? sign.replace( /[\\^$.*+?()[\]{}|/]/, '\\$&' ))
    .join( '' ))

  return new RegExp( source.join( '\\s+' ), 'iu' )

}

/** Finds the words in everything that a document says itself. A field or a paragraph is listed once. */

export function findWords( document: EditableDocument<Record<string, unknown>>, words: string, { text, definitions }: FindOptions ): FoundPlace[] {

  const pattern = createPattern( words )

  // Visitors don't see an address. It only counts for something that looks like one, or like a phone number.

  const isAddress = /[\d/.:@]/.test( words )

  const places = findOwnEntries( document, definitions ).flatMap(({ field, value, definition }): FoundPlace[] => {

    if ( definition.kind === 'markdown' && typeof value === 'string' )
      return findInText( field, value, pattern, isAddress )

    if ( isText( definition ) || definition.kind === 'number' )
      return describe( field, String( value ?? '' ), pattern )

    if ( definition.kind === 'link' && isAddress )
      return describe( field, String( value ?? '' ), pattern ).map( place => ({ ...place, isLink: true }))

    return []

  })

  return text ? [ ...places, ...findInText( 'body', text, pattern, isAddress ) ] : places

}

// ---- [ MARKDOWN ]

/** Looks through what an editor can change. The parts of a developer are left out. */

function findInText( field: string, source: string, pattern: RegExp, isAddress: boolean ) {

  const lines = findBlocks( source ).flatMap( block => block.content ? findLines( block.content ) : [])
  const links = new Set<string>()

  return lines.flatMap(( line, index ): FoundPlace[] => {

    const text  = readLine( line )
    const found = describe( field, text, pattern )

    if ( found[0] )
      return [{ ...found[0], index: count( lines.slice( 0, index ).map( readLine ), found[0].words ) }]

    const link = isAddress ? findLink( line, pattern ) : undefined

    if ( !link || links.has( link ))
      return []

    links.add( link )

    return describe( field, link, pattern ).map( place => ({ ...place, isLink: true, address: link }))

  })

}

/** Finds the paragraphs, headings, items of lists and code, which hold the words themselves. */

function findLines( node: BlockContent ): BlockContent[] {

  return [ 'paragraph', 'heading', CODE_BLOCK ].includes( node.type ) ? [ node ] : ( node.content ?? [] ).flatMap( findLines )

}

function readLine( line: BlockContent ) {

  return ( line.content ?? [] ).map( node => node.text ?? GAP ).join( '' )

}

function findLink( line: BlockContent, pattern: RegExp ) {

  return ( line.content ?? [] )
    .flatMap( node => node.marks ?? [] )
    .map( mark => mark.attrs?.href )
    .find( address => address && pattern.test( address ))

}

/** Counts how often the same words come before, so the editor opens the right ones. */

function count( lines: string[], words: string ) {

  return lines.reduce(( sum, line ) => sum + line.split( words ).length - 1, 0 )

}

// ---- [ WORDS ]

/** Cuts out the words, with a little of what is around them. */

function describe( field: string, text: string, pattern: RegExp ): FoundPlace[] {

  const found = text.match( pattern )

  if ( !found )
    return []

  const words = found[0]
  const start = found.index!

  return [{ field, words, after: getEnd( text.slice( start + words.length )), before: getStart( text.slice( 0, start )) }]

}

/** Starts with a whole word. */

function getStart( text: string ) {

  const plain = clean( text )

  return plain.length > BEFORE ? `… ${plain.slice( -BEFORE ).replace( /^\S*\s/, '' )}` : plain

}

function getEnd( text: string ) {

  return clean( text.slice( 0, AFTER ))

}

function clean( text: string ) {

  return text.replaceAll( GAP, '' ).replace( /\s+/g, ' ' )

}
