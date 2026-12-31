import { CODE_BLOCK } from '../../shared/code'
import { createError } from 'h3'
import { assertKnownUpload } from './uploads'

import {
  findBlocks,
  writeBlock,
  applyChanges,
  isSameContent,
  describeSource,
  findDefinitions
} from './markdown'

import {
  getImages,
  cleanContent,
  LOCKED_BLOCK,
  cleanDocument,
  getLockedParts
} from './rich-text'

import type { BlockContent } from '../../types'
import type { Block, BlockChange } from './markdown'

/** The blocks of one text, matched with those of another version of it. */

interface Alignment {
  /** For each old block, the position of what became of it. Undefined when it was removed. */
  pairs: ( number | undefined )[]
  /** Positions of new blocks, by the old one they follow. The first ones are under -1. */
  added: Map<number, number[]>
}

interface Conflict {
  mine:   string
  theirs: string
}

export type Side = 'mine' | 'theirs'

/** Comparing takes longer with every block, and the whole site waits for it. A long article has some hundred. */

const MAX_BLOCKS = 1000

/** Tells whether visitors see nothing of a block, and owners neither. Such as a developer's comment. */

export function isHidden({ type, source }: Block ) {

  return type === 'definition' || type === 'footnoteDefinition' || ( type === 'html' && !source.replace( /<!--[\s\S]*?-->/g, '' ).trim())

}

/** Turns a Markdown text into the document the editor works with. */

export function readDocument( blocks: Block[] ): BlockContent {

  return {
    type:    'doc',
    content: blocks.filter( block => !isHidden( block )).map( block => block.content ?? { type: LOCKED_BLOCK, attrs: { key: block.key } })
  }

}

// ---- [ SAVING ]

/**
 * Turns what an editor wrote into Markdown. Only blocks that changed are written again.
 *
 * @param input A whole document from the browser
 * @param before The text it was made from
 * @param isSimple Whether it is a field, which gets no new headings, quotes, code and images
 */

export function writeDocument( input: unknown, before: string, isSimple = false ) {

  const nodes  = cleanDocument( input )
  const blocks = findBlocks( before ).filter( block => !isHidden( block ))

  if ( !nodes )
    throw createError({ statusCode: 422, message: 'This text has something that can\'t be saved here.' })

  // A text that a developer wrote may be longer, but can't grow here

  if ( nodes.length > Math.max( MAX_BLOCKS, blocks.length ))
    throw createError({ statusCode: 422, message: 'This text is too long to edit here. Split it over several pages.' })

  assertLocked( nodes, blocks )

  const old    = blocks.map( block => block.content ? cleanContent( block.content ) ?? block.content : { type: LOCKED_BLOCK, attrs: { key: block.key } })
  const { pairs, added } = align( old, nodes, isSameContent, findWords )

  const fresh = nodes.filter(( node, index ) => !old.some(( block, from ) => pairs[from] === index && block.type === node.type ))

  if ( isSimple && fresh.some( node => [ 'heading', 'blockquote', CODE_BLOCK ].includes( node.type )))
    throw createError({ statusCode: 422, message: 'This field has no headings, quotes and code. Use normal text.' })

  // An image that was there may be on another website. New ones come from the gallery.

  const known  = new Set( old.flatMap( getImages ))
  const images = nodes.flatMap( getImages ).filter( path => !known.has( path ))

  if ( isSimple && images.length )
    throw createError({ statusCode: 422, message: 'This field has no images. Use normal text.' })

  images.forEach( path => assertKnownUpload( 'image', path ))

  const definitions = findDefinitions( before )

  const changes = pairs.flatMap<BlockChange>(( to, from ) => {

    const { key, source } = blocks[from]!

    if ( to === undefined )
      return [{ key, text: null }]

    return isSameContent( old[from]!, nodes[to]! ) ? [] : [{ key, text: write( nodes[to]!, source ) }]

  })

  for ( const [ from, positions ] of added )
    changes.push( ...addBlocks( blocks[from]?.key ?? '', positions.map( position => write( nodes[position]!, '' ))))

  const result = changes.length ? applyChanges( before, changes ) : before

  if ( result === undefined )
    throw createUnsafe()

  return result

  function write( node: BlockContent, source: string ) {

    const written = node.type === LOCKED_BLOCK ? undefined : writeBlock( node, source, before, definitions )

    if ( written === undefined )
      throw createUnsafe()

    return written

  }

}

/** Refuses a text in which a developer's part is missing, changed, copied or somewhere else. */

function assertLocked( nodes: BlockContent[], blocks: Block[] ) {

  const before = blocks.flatMap( block => block.content ? getLockedParts( block.content ) : [ block.key ])
  const after  = nodes.flatMap( node => node.type === LOCKED_BLOCK ? [ String( node.attrs?.key ) ] : getLockedParts( node ))

  if ( before.join( '\0' ) !== after.join( '\0' ))
    throw createError({ statusCode: 422, message: 'This has a part that only a developer can change. Undo to bring it back.' })

}

function createUnsafe() {

  return createError({ statusCode: 422, message: 'This can\'t be saved, because the content file would read it differently. Try it in simpler words, or ask a developer.' })

}

/** Puts blocks behind another one, each after the one before it. */

function addBlocks( after: string, texts: string[] ) {

  return texts.map<BlockChange>(( text, index ) => ({
    text,
    key:   `+${after}+${index}`,
    after: index ? `+${after}+${index - 1}` : after
  }))

}

// ---- [ COMBINING ]

/**
 * Combines two changes to the same text. Each block is taken from the one who changed it.
 *
 * @param prefer Whose version to use for a block both changed
 * @returns the blocks both changed, and the new text, which is undefined when it can't be made safely
 */

export function mergeTexts( base: string, mine: string, theirs: string, prefer: Side = 'mine' ) {

  if ( base === theirs || mine === theirs )
    return { text: mine, conflicts: [] }

  const [ old, own, other ] = [ base, mine, theirs ].map( text => findBlocks( text ).map( block => block.source )) as [ string[], string[], string[] ]

  const keys      = findBlocks( theirs ).map( block => block.key )
  const ownPlaces = align( old, own, isSame, splitWords )
  const places    = align( old, other, isSame, splitWords )
  const changes   = [] as BlockChange[]
  const conflicts = [] as Conflict[]

  // Where the next new block goes: behind the latest one that is still there

  let after = ''

  add( -1 )

  for ( const [ index, source ] of old.entries()) {

    const place    = places.pairs[index]
    const ownPlace = ownPlaces.pairs[index]
    const current  = place === undefined ? null : other[place]!
    const wanted   = ownPlace === undefined ? null : own[ownPlace]!

    const isConflict = wanted !== source && current !== source && wanted !== current
    const isMine     = wanted !== source && wanted !== current && ( !isConflict || prefer === 'mine' )

    if ( isConflict )
      conflicts.push({ mine: wanted ?? '', theirs: current ?? '' })

    if ( place !== undefined )
      after = keys[place]!

    if ( isMine && place !== undefined )
      changes.push({ key: keys[place]!, text: wanted })
    else if ( isMine && wanted !== null )
      append( wanted, index )

    add( index )

  }

  return { conflicts, text: applyChanges( theirs, changes ) }

  /** Takes over the blocks that were added here, except those the other side added too. */

  function add( index: number ) {

    const known = places.added.get( index ) ?? []

    for ( const position of ownPlaces.added.get( index ) ?? [] ) {

      const same = known.find( place => other[place] === own[position] )

      if ( same === undefined )
        append( own[position]!, index )
      else
        after = keys[same]!

    }

  }

  function append( text: string, index: number ) {

    const key = `+${index}+${changes.length}`

    changes.push({ key, text, after })
    after = key

  }

}

/** Says in plain words what is different in a text. */

export function describeChanges( before: string, after: string ) {

  const [ old, current ] = [ before, after ].map( text => findBlocks( text ).filter( block => !isHidden( block )).map( block => block.source )) as [ string[], string[] ]

  const { pairs, added } = align( old, current, isSame, splitWords )

  const changed = pairs.flatMap(( to, from ) => to !== undefined && old[from] === current[to] ? [] : [{ from, to }])
  const news    = [ ...changed.flatMap(({ to }) => to ?? [] ), ...[ ...added.values() ].flat() ].sort(( a, b ) => a - b )

  return {
    before: describeSources( changed.map(({ from }) => old[from]! )),
    after:  describeSources( news.map( position => current[position]! ))
  }

}

export function describeSources( sources: string[] ) {

  return sources.map( describeSource ).filter( Boolean ).join( ' … ' )

}

// ---- [ MATCHING ]

// More than any number of similar blocks together

const EQUAL = 10_000

/** Less in common than this, and two blocks are probably different ones. */

const SIMILAR = 0.3

/** Finds out what became of each block. Those that are the same at both ends need no closer look. */

function align<T>( before: T[], after: T[], isEqual: ( a: T, b: T ) => boolean, getWords: ( block: T ) => Set<string> ): Alignment {

  const shorter = Math.min( before.length, after.length )

  let start = 0
  let end   = 0

  while ( start < shorter && isEqual( before[start]!, after[start]! ))
    start++

  while ( end < shorter - start && isEqual( before.at( -1 - end )!, after.at( -1 - end )! ))
    end++

  const middle = alignMiddle( before.slice( start, before.length - end ), after.slice( start, after.length - end ), isEqual, getWords )
  const shift  = after.length - before.length

  return {
    pairs: before.map(( _, from ) => {

      if ( from < start )
        return from

      if ( from >= before.length - end )
        return from + shift

      const to = middle.pairs[from - start]

      return to === undefined ? undefined : to + start

    }),
    added: new Map([ ...middle.added ].map(([ from, positions ]) => [ from + start, positions.map( to => to + start ) ]))
  }

}

/** Matches the same blocks first, then those with many of the same words, and then those at the same place. */

function alignMiddle<T>( before: T[], after: T[], isEqual: ( a: T, b: T ) => boolean, getWords: ( block: T ) => Set<string> ): Alignment {

  const oldWords = before.map( getWords )
  const newWords = after.map( getWords )

  const scores = before.map(( a, from ) => after.map(( b, to ) => {
    const likeness = compareWords( oldWords[from]!, newWords[to]! )
    return isEqual( a, b ) ? EQUAL : likeness > SIMILAR ? likeness : 0
  }))

  // The best total from each pair of positions to the end

  const best = Array.from({ length: before.length + 1 }, () => new Array<number>( after.length + 1 ).fill( 0 ))

  for ( let from = before.length - 1; from >= 0; from-- ) {
    for ( let to = after.length - 1; to >= 0; to-- )
      best[from]![to] = Math.max( best[from + 1]![to]!, best[from]![to + 1]!, scores[from]![to]! && scores[from]![to]! + best[from + 1]![to + 1]! )
  }

  const pairs = new Array<number | undefined>( before.length ).fill( undefined )
  const added = new Map<number, number[]>()

  let from = 0
  let to   = 0

  let removed = [] as number[]
  let fresh   = [] as number[]

  while ( from < before.length || to < after.length ) {

    const score = scores[from]?.[to]

    if ( score && best[from]![to] === score + best[from + 1]![to + 1]! ) {

      settle()
      pairs[from++] = to++

    }
    else if ( to >= after.length || ( from < before.length && best[from]![to] === best[from + 1]![to] ))
      removed.push( from++ )
    else
      fresh.push( to++ )

  }

  settle()

  return { pairs, added }

  /** What is left between two matches belongs together in order. */

  function settle() {

    const count = Math.min( removed.length, fresh.length )

    for ( let index = 0; index < count; index++ )
      pairs[removed[index]!] = fresh[index]

    if ( fresh.length > count )
      added.set( from - 1, fresh.slice( count ))

    removed = []
    fresh   = []

  }

}

function compareWords( a: Set<string>, b: Set<string> ) {

  const shared = [ ...a ].filter( word => b.has( word )).length

  return shared && shared / Math.max( a.size, b.size )

}

function isSame( a: string, b: string ) {

  return a === b

}

function splitWords( text: string ) {

  return new Set( text.toLowerCase().match( /[\p{L}\p{N}]+/gu ))

}

function findWords( node: BlockContent ): Set<string> {

  // A developer's part only ever matches itself

  return node.type === LOCKED_BLOCK ? new Set() : splitWords( JSON.stringify( node.content, [ 'text', 'content' ] ).replace( /"(text|content)":/g, '' ))

}
