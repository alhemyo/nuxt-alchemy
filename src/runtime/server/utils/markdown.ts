import remarkGfm from 'remark-gfm'
import remarkMdc from 'remark-mdc'
import remarkParse from 'remark-parse'
import remarkStringify from 'remark-stringify'

import { unified } from 'unified'
import { toString } from 'mdast-util-to-string'
import { createHash } from 'node:crypto'
import { readContent, writeContent } from './rich-text'

import type { Root, Nodes } from 'mdast'
import type { BlockContent } from '../../types'

/** One part of a Markdown text, such as a paragraph or a table. An exact piece of the file. */

export interface Block {
  /** Identifies it by its own text. The same text twice gets a number. */
  key:      string
  type:     string
  end:      number
  start:    number
  source:   string
  /** What an editor can change. Missing for a block that is shown, but locked. */
  content?: BlockContent
}

/** One change to a Markdown text. */

export interface BlockChange {
  key:    string
  /** The new source, or null when the block is removed. */
  text:   string | null
  /** Only for a new block: the one it comes after, or an empty text for the start. */
  after?: string
}

interface Entry {
  source:    string
  isChanged: boolean
  /** Position in the text without the changes. Missing for a new block. */
  index?:  number
}

const FRONT_MATTER = /^\uFEFF?---[^\S\n]*\n(?:[\s\S]*?\n)?---[^\S\n]*(?:\n|$)/

/** Parts that say something about others, and show nothing where they are. */

const DEFINITIONS = [ 'definition', 'footnoteDefinition' ]

// Two lists after each other would become one. A comment keeps them apart, and visitors don't see it.

const LIST_SEPARATOR = '\n\n<!-- -->\n\n'

// In the order Nuxt Content uses them, which decides who reads a footnote

const parser = unified().use( remarkParse ).use( remarkMdc ).use( remarkGfm )

// ---- [ READING ]

/** Splits a Markdown file into its front matter, with the lines around it, and its text. */

export function splitPage( source: string ) {

  const matter = source.match( FRONT_MATTER )?.[0] ?? ''

  return { matter, text: source.slice( matter.length ) }

}

/** Splits a Markdown text into blocks. Between them is nothing but empty lines. */

export function findBlocks( text: string ) {

  const root  = parser.parse( text ) as Root
  const known = new Map<string, number>()

  return root.children.map<Block>( node => {

    const start  = node.position!.start.offset!
    const end    = node.position!.end.offset!
    const source = text.slice( start, end )
    const hash   = createHash( 'sha256' ).update( source ).digest( 'hex' ).slice( 0, 12 )
    const count  = ( known.get( hash ) ?? 0 ) + 1

    known.set( hash, count )

    return {
      end,
      start,
      source,
      key:     count === 1 ? hash : `${hash}-${count}`,
      type:    node.type,
      content: readContent( node, root, text )
    }

  })

}

/** Like `findBlocks`, for a text that was just written. Some, such as an open `{{`, stop the parser. */

function tryBlocks( text: string ) {

  try {

    return findBlocks( text )

  }
  catch {

    return undefined

  }

}

export function hasText( text: string | undefined ) {

  return Boolean( text?.trim())

}

/** Describes a block in plain words, for a list of changes. */

export function describeSource( source: string ) {

  const text = findTexts( parser.parse( source ) as Root ).join( ' ' ).replace( /\s+/g, ' ' ).trim()

  // An image without a description has no words

  return text || ( /!\[/.test( source ) ? 'Image' : '' )

}

/** Items of a list are separate texts, whose words must not run together. */

function findTexts( node: Nodes ): string[] {

  const isGroup = [ 'root', 'list', 'listItem', 'blockquote' ].includes( node.type )

  return isGroup && 'children' in node ? node.children.flatMap( findTexts ) : [ toString( node, { includeHtml: false }) ]

}

// ---- [ WRITING ]

/** Finds what links and footnotes in other blocks refer to. */

export function findDefinitions( text: string ) {

  return findBlocks( text ).filter( block => DEFINITIONS.includes( block.type ))

}

/**
 * Turns what an editor wrote into Markdown, in the style of the block it replaces.
 *
 * The result is read again, to prove that it says the same.
 *
 * @param before Source of the block as it was. Empty for a new one.
 * @param text The whole text, which shows the style to use for a new block
 * @param definitions What `findDefinitions` finds in it. Only once for many blocks, as reading a long text takes time.
 * @returns undefined when it can't be written safely
 */

export function writeBlock( content: BlockContent, before: string, text: string, definitions = findDefinitions( text )) {

  const root = writeContent( content )

  // Some characters mean something only in Nuxt Content, such as a colon before a word

  // A block without any formatting follows the rest of the page

  const style   = getStyle([ before, text ])
  const plain   = stringify( root, style, false )
  const careful = stringify( root, style, true )
  const lines   = keepLines( plain, before )

  for ( const source of [ keepIndent( lines, before ), lines, plain, careful ]) {

    // Links and footnotes only mean something together with their definitions

    const blocks = tryBlocks( [ source, ...definitions.map( block => block.source ) ].join( '\n\n' ))

    if ( blocks?.length === definitions.length + 1 && blocks[0]!.source === source && blocks[0]!.content && isSameContent( blocks[0]!.content, content ))
      return source

  }

  return undefined

}

/** Breaks lines where the developer did, so a change shows only the lines it is in. */

function keepLines( source: string, before: string ) {

  let result = source
  let start  = 0

  for ( const [ , last, first ] of before.matchAll( /(\S+)\n(?=(\S+))/g )) {

    const index = result.indexOf( `${last} ${first}`, start )

    if ( index === -1 )
      continue

    const end = index + last!.length

    result = `${result.slice( 0, end )}\n${result.slice( end + 1 )}`
    start  = end + 1

  }

  return result

}

/** Moves lists inside a list as far to the right as the developer did. */

function keepIndent( source: string, before: string ) {

  const indent = before.match( /^( +)[*+-] /m )?.[1]?.length

  return indent ? source.replace( /^ +/gm, spaces => ' '.repeat( spaces.length / 2 * indent )) : source

}

function stringify( root: Root, options: ReturnType<typeof getStyle>, isCareful: boolean ) {

  const unsafe = isCareful ? [ ':', '{', '[' ].map( character => ({ character, inConstruct: 'phrasing' as const })) : []

  const source = unified()
    .use( remarkMdc )
    .use( remarkGfm )
    .use( remarkStringify, { ...options, unsafe })
    .stringify( root as never )

  return String( source ).trim()

}

/** Follows how the developer writes, so a change shows only what is different. */

function getStyle( examples: string[] ) {

  const find = ( pattern: RegExp ) => examples.map( example => example.match( pattern )?.[1] ).find( Boolean )

  const bullet   = find( /^ {0,3}([*+-]) /m ) ?? '-'
  const strong   = find( /(?:^|[^\w\\*])(\*\*|__)[^\s*_]/ ) ?? '**'
  const ordered  = find( /^ {0,3}\d+([.)]) /m ) ?? '.'
  const emphasis = find( /(?:^|[^\w\\*])([*_])[^\s*_]/ ) ?? '_'
  const fence    = find( /^ {0,3}(`|~)\1\1/m ) ?? '`'

  return {
    fence:         fence as '`' | '~',
    bullet:        bullet as '*' | '+' | '-',
    strong:        strong[0] as '*' | '_',
    emphasis:      emphasis as '*' | '_',
    bulletOther:   bullet === '-' ? '*' as const : '-' as const,
    bulletOrdered: ordered as '.' | ')'
  }

}

/** An address in a text becomes a link by itself when it is read again. That is no difference. */

export function isSameContent( a: BlockContent, b: BlockContent ) {

  return JSON.stringify( simplify( a )) === JSON.stringify( simplify( b ))

}

function simplify( node: BlockContent ): unknown {

  const marks = ( node.marks ?? [] ).filter( mark => mark.type !== 'link' || !isOwnAddress( node.text, String( mark.attrs?.href )))

  return {
    type:    node.type,
    text:    node.text,
    attrs:   node.attrs,
    marks:   marks.map( mark => JSON.stringify([ mark.type, mark.attrs?.href, mark.attrs?.title ?? null ])).sort(),
    content: joinTexts(( node.content ?? [] ).map( simplify ) as SimpleNode[] )
  }

}

interface SimpleNode {
  type:  string
  text?: string
  marks: string[]
}

function joinTexts( nodes: SimpleNode[] ) {

  return nodes.reduce<SimpleNode[]>(( result, node ) => {

    const last = result.at( -1 )

    if ( last?.type === 'text' && node.type === 'text' && last.marks.join() === node.marks.join())
      last.text = `${last.text}${node.text}`
    else
      result.push({ ...node })

    return result

  }, [])

}

function isOwnAddress( text: string | undefined, href: string ) {

  return [ text, `http://${text}`, `mailto:${text}` ].includes( href )

}

// ---- [ CHANGING ]

/**
 * Puts changes into a text. Everything else stays exactly as it was.
 *
 * @returns undefined when a change would affect another part of the text
 */

export function applyChanges( text: string, changes: BlockChange[] ) {

  const blocks  = findBlocks( text )
  const byKey   = new Map( changes.map( change => [ change.key, change ]))
  const entries = [] as Entry[]

  addNew( '' )

  for ( const [ index, block ] of blocks.entries()) {

    const change = byKey.get( block.key )

    if ( !change )
      entries.push({ index, source: block.source, isChanged: false })
    else if ( change.text !== null )
      entries.push({ index, source: change.text, isChanged: true })

    addNew( block.key )

  }

  const result = joinEntries( text, blocks, entries )
  const after  = tryBlocks( result )

  if ( !after )
    return undefined

  const shown  = after.filter( block => block.source !== '<!-- -->' || entries.some( entry => entry.source === block.source ))

  if ( shown.length !== entries.length || shown.some(( block, index ) => block.source !== entries[index]!.source ))
    return undefined

  return result

  /** Adds new blocks behind another one. The latest comes first, as it was put there last. */

  function addNew( after: string ) {

    const added = changes
      .filter( change => change.after === after && change.text !== null )
      .sort(( a, b ) => a.key < b.key ? 1 : -1 )

    for ( const { key, text: source } of added ) {

      entries.push({ source: source!, isChanged: true })
      addNew( key )

    }

  }

}

/** Keeps the empty lines between blocks that were next to each other before. */

function joinEntries( text: string, blocks: Block[], entries: Entry[] ) {

  if ( !entries.length )
    return ''

  const start = text.slice( 0, blocks[0]?.start ?? 0 )
  const end   = blocks.length ? text.slice( blocks.at( -1 )!.end ) : '\n'

  const parts = entries.map(( entry, position ) => {

    const before = entries[position - 1]

    if ( !before )
      return entry.source

    const isNeighbour = before.index !== undefined && entry.index === before.index + 1
    const gap         = isNeighbour ? text.slice( blocks[before.index!]!.end, blocks[entry.index!]!.start ) : '\n\n'

    // Without an empty line, a changed block could become part of the one before it

    const isTight  = entry.isChanged || before.isChanged ? gap.split( '\n' ).length < 3 : false
    const isMerged = isList( before.source ) && isList( entry.source ) && ( !isNeighbour || entry.isChanged || before.isChanged )

    return `${isMerged ? LIST_SEPARATOR : isTight ? '\n\n' : gap}${entry.source}`

  })

  return start + parts.join( '' ) + end

}

function isList( source: string ) {

  return /^([*+-]|\d+[.)])\s/.test( source )

}
