import { toString } from 'mdast-util-to-string'
import { CODE_BLOCK } from '../../shared/code'
import { isSafeLink } from '../../shared/links'
import { isImageSource } from '../../shared/images'
import { isPlaceholder } from './placeholders'
import { isDeepStrictEqual } from 'node:util'

import type { BlockContent, TextMark } from '../../types'

import type {
  Code,
  List,
  Root,
  Nodes,
  Image,
  Heading,
  ListItem,
  Paragraph,
  Definition,
  RootContent,
  PhrasingContent
} from 'mdast'

/** Reads one block, with what is needed to look up its text and its links. */

interface Source {
  root: Root
  text: string
}


// ---- [ FROM MARKDOWN ]

/**
 * Turns a block into the form the editor works with.
 *
 * @returns undefined for a block that holds something owners can't edit
 */

export function readContent( node: RootContent, root: Root, text: string ) {

  return readBlock( node, { root, text })

}

function readBlock( node: RootContent, source: Source ): BlockContent | undefined {

  switch ( node.type ) {
    case 'paragraph':  return readParagraph( node, source )
    case 'heading':    return readHeading( node, source )
    case 'blockquote': return readGroup( 'blockquote', node.children, source, [ 'paragraph' ])
    case 'list':       return readList( node, source )
    case 'code':       return readCode( node )
    default:           return undefined
  }

}

function readHeading( node: Heading, source: Source ): BlockContent | undefined {

  const content = readInline( node.children, [], source )

  // Written over several lines, which a heading of the editor can't have

  return content.length && !content.some( item => item.type === 'hard_break' ) ? { type: 'heading', attrs: { level: node.depth }, content } : undefined

}

function readParagraph( node: Paragraph, source: Source ): BlockContent | undefined {

  const content = readInline( node.children, [], source )

  // Nothing but a component. Without words around it, there is nothing to edit.

  return content.some( item => item.type === 'image' || ( item.type === 'text' && item.text?.trim())) ? { type: 'paragraph', content } : undefined

}

/** Reads code, with what is said about it behind the three signs above. Without any code, there is nothing to click. */

function readCode({ lang, meta, value }: Code ): BlockContent | undefined {

  return value.trim() ? { type: CODE_BLOCK, attrs: { info: [ lang, meta ].filter( Boolean ).join( ' ' ) }, content: [ { type: 'text', text: value } ] } : undefined

}

function readList( node: List, source: Source ): BlockContent | undefined {

  const items = node.children.map( item => readItem( item, source ))

  if ( items.some( item => !item ))
    return undefined

  return {
    type:    node.ordered ? 'ordered_list' : 'bullet_list',
    attrs:   node.ordered ? { order: node.start ?? 1, isLoose: isLoose( node ) } : { isLoose: isLoose( node ) },
    content: items as BlockContent[]
  }

}

function isLoose( node: List ) {

  return Boolean( node.spread ) || node.children.some( item => item.spread )

}

function readItem( node: ListItem, source: Source ) {

  const isPlain = typeof node.checked !== 'boolean' && node.children[0]?.type === 'paragraph'

  return isPlain ? readGroup( 'list_item', node.children, source, [ 'paragraph', 'list' ]) : undefined

}

function readGroup( type: string, children: RootContent[], source: Source, allowed: string[] ): BlockContent | undefined {

  const content = children.map( child => allowed.includes( child.type ) ? readBlock( child, source ) : undefined )

  return content.length && content.every( Boolean ) ? { type, content: content as BlockContent[] } : undefined

}

function readInline( nodes: PhrasingContent[], marks: TextMark[], source: Source ): BlockContent[] {

  const content = nodes.flatMap<BlockContent>( node => {

    switch ( node.type ) {
      case 'text':     return [ withMarks({ type: 'text', text: node.value.replace( /\s*\n\s*/g, ' ' ) }, marks ) ]
      case 'break':    return [ withMarks({ type: 'hard_break' }, marks ) ]
      case 'strong':   return readInline( node.children, [ ...marks, { type: 'strong' } ], source )
      case 'emphasis': return readInline( node.children, [ ...marks, { type: 'em' } ], source )
    }

    if ( node.type === 'image' && isPlainImage( node ))
      return [ withMarks({ type: 'image', attrs: { src: node.url, alt: node.alt ?? '', title: node.title ?? null } }, marks ) ]

    const link = readLink( node, source.root )

    if ( link && 'children' in node )
      return readInline( node.children, [ ...marks, link ], source )

    const piece = source.text.slice( node.position!.start.offset, node.position!.end.offset )

    // MDC takes these brackets for a part without a name, but they are there to be filled in

    if ( isPlaceholder( piece ))
      return [ withMarks({ type: 'text', text: piece }, marks ) ]

    return [ withMarks({ type: 'locked', attrs: { source: piece, label: describeLocked( node, piece ) } }, marks ) ]

  })

  return joinTexts( content )

}

/** Puts neighbours that look the same together, as the editor does. */

function joinTexts( nodes: BlockContent[] ) {

  return nodes.reduce<BlockContent[]>(( result, node ) => {

    const last = result.at( -1 )

    if ( last?.type === 'text' && node.type === 'text' && isDeepStrictEqual( last.marks, node.marks ))
      return [ ...result.slice( 0, -1 ), { ...last, text: `${last.text}${node.text}` } ]

    return [ ...result, node ]

  }, [])

}

function withMarks( node: BlockContent, marks: TextMark[] ) {

  return marks.length ? { ...node, marks } : node

}

/** Reads a link, also one whose address is somewhere else in the file. */

function readLink( node: PhrasingContent, root: Root ): TextMark | undefined {

  const target = node.type === 'linkReference'
    ? root.children.find(( item ): item is Definition => item.type === 'definition' && item.identifier === node.identifier )
    : node.type === 'link' ? node : undefined

  return target && !hasAttributes( node ) && isSafeLink( target.url ) ? { type: 'link', attrs: { href: target.url, title: target.title ?? null } } : undefined

}

/** Tells whether MDC added something, such as a class, which the editor would lose. */

function hasAttributes( node: Nodes ) {

  return Object.keys(( node as { attributes?: object }).attributes ?? {}).length > 0

}

function isPlainImage( node: Image ) {

  return !hasAttributes( node ) && isImageSource( node.url )

}

function describeLocked( node: Nodes, source: string ) {

  if ( node.type === 'footnoteReference' )
    return node.identifier

  return toString( node ).trim() || ( node as { name?: string }).name || source

}

// ---- [ TO MARKDOWN ]

/** Turns a checked block of the editor into Markdown's own structure. */

export function writeContent( content: BlockContent ): Root {

  return { type: 'root', children: [ writeNode( content ) as RootContent ] }

}

function writeNode( node: BlockContent ): Nodes {

  const { attrs = {}, content = [] } = node

  switch ( node.type ) {
    case 'heading':      return { type: 'heading', depth: attrs.level as 2, children: writeInline( content ) }
    case 'blockquote':   return { type: 'blockquote', children: content.map( writeNode ) as Paragraph[] }
    case CODE_BLOCK:     return writeCode( node )
    case 'list_item':    return { type: 'listItem', spread: false, children: content.map( writeNode ) as Paragraph[] }
    case 'bullet_list':  return writeList( node, { ordered: false })
    case 'ordered_list': return writeList( node, { ordered: true, start: attrs.order as number })
    default:             return { type: 'paragraph', children: writeInline( content ) }
  }

}

function writeCode({ attrs, content = [] }: BlockContent ): Code {

  const [ , lang, meta ] = String( attrs?.info ).match( /^(\S*)\s*(.*)$/ )!

  return { type: 'code', lang: lang || null, meta: meta || null, value: content.map( node => node.text ).join( '' ) }

}

function writeList({ attrs, content = [] }: BlockContent, options: Partial<List> ): List {

  const spread = Boolean( attrs?.isLoose )
  const items  = content.map( item => ({ ...writeNode( item ) as ListItem, spread }))

  return { type: 'list', spread, ...options, children: items }

}

/** Turns marks on pieces of text into groups around them, the widest first. */

function writeInline( nodes: BlockContent[], depth = 0 ): PhrasingContent[] {

  const result = [] as PhrasingContent[]

  for ( let index = 0; index < nodes.length; index++ ) {

    const node = nodes[index]!
    const mark = node.marks?.[depth]

    if ( !mark ) {

      result.push( writePiece( node ))
      continue

    }

    // Everything that follows with the same mark belongs to the same group

    let end = index + 1

    while ( end < nodes.length && isSameMark( nodes[end]!.marks?.[depth], mark ))
      end++

    result.push( writeMark( mark, writeInline( nodes.slice( index, end ), depth + 1 )))
    index = end - 1

  }

  return result

}

function writePiece( node: BlockContent ): PhrasingContent {

  switch ( node.type ) {
    case 'image':      return { type: 'image', url: String( node.attrs?.src ), alt: String( node.attrs?.alt ), title: node.attrs?.title as string | null }
    case 'hard_break': return { type: 'break' }
    case 'locked':     return { type: 'html', value: String( node.attrs?.source ) }
    default:           return { type: 'text', value: node.text ?? '' }
  }

}

function writeMark({ type, attrs }: TextMark, children: PhrasingContent[] ): PhrasingContent {

  switch ( type ) {
    case 'link':   return { type: 'link', url: String( attrs?.href ), title: attrs?.title, children: children as never }
    case 'strong': return { type: 'strong', children }
    default:       return { type: 'emphasis', children }
  }

}

function isSameMark( a: TextMark | undefined, b: TextMark ) {

  return a?.type === b.type && a.attrs?.href === b.attrs?.href

}

// ---- [ CHECKING ]

const INLINE = [ 'text', 'image', 'locked', 'hard_break' ]
const LISTS  = [ 'bullet_list', 'ordered_list' ]

/** What each kind of block may hold. Anything else is refused. */

const CHILDREN: Record<string, string[]> = {
  heading:      [ 'text', 'image', 'locked' ],
  paragraph:    INLINE,
  list_item:    [ 'paragraph', ...LISTS ],
  code_block:   [ 'text' ],
  blockquote:   [ 'paragraph' ],
  bullet_list:  [ 'list_item' ],
  ordered_list: [ 'list_item' ]
}

/** Stands for a whole block that only a developer can change. The server knows what is in it. */

export const LOCKED_BLOCK = 'locked_block'

const MARKS     = [ 'link', 'strong', 'em' ]
const MAX_DEPTH = 12

/**
 * Takes over a whole text from a browser, block by block. Empty paragraphs are left out.
 *
 * @returns undefined when it holds anything that isn't allowed
 */

export function cleanDocument( input: unknown ): BlockContent[] | undefined {

  const { type, content = [] } = ( input ?? {}) as Partial<BlockContent>

  if ( type !== 'doc' || !Array.isArray( content ))
    return undefined

  const blocks = dropEmpty( content ).map( node => node?.type === LOCKED_BLOCK
    ? { type: LOCKED_BLOCK, attrs: { key: String( node.attrs?.key ) } }
    : cleanContent( node )
  )

  return blocks.every( Boolean ) ? blocks as BlockContent[] : undefined

}

/** People leave empty lines behind. Markdown has no place for them. */

function dropEmpty( nodes: BlockContent[], depth = 0 ): BlockContent[] {

  return nodes.flatMap( node => {

    const isText  = [ 'heading', 'paragraph', CODE_BLOCK ].includes( node?.type )
    const isGroup = Object.hasOwn( CHILDREN, String( node?.type )) && !isText

    if ( depth > MAX_DEPTH || ( !isText && !isGroup ))
      return [ node ]

    const content = Array.isArray( node.content ) ? node.content : []

    if ( isText )
      return content.every( isBlank ) ? [] : [ node ]

    const children = dropEmpty( content, depth + 1 )

    // An item without words of its own hands on the items inside it

    if ( node.type === 'list_item' && children[0]?.type.endsWith( '_list' ))
      return children.flatMap( child => child.content ?? [] )

    return children.length ? [{ ...node, content: children }] : []

  })

}

function isBlank( node: BlockContent | undefined ) {

  return node?.type === 'hard_break' || ( node?.type === 'text' && typeof node.text === 'string' && !node.text.trim())

}

/**
 * Takes over only what is allowed from what a browser sent, and tidies it.
 *
 * @returns undefined when it holds anything else
 */

export function cleanContent( input: unknown, depth = 0 ): BlockContent | undefined {

  const { type, attrs, content } = ( input ?? {}) as Partial<BlockContent>
  const allowed = Object.hasOwn( CHILDREN, String( type )) ? CHILDREN[type!]! : undefined

  // Only list items are never on their own

  if ( !allowed || depth > MAX_DEPTH || ( !depth && type === 'list_item' ) || !Array.isArray( content ))
    return undefined

  if ( content.some( child => !allowed.includes(( child as BlockContent | null )?.type ?? '' )))
    return undefined

  if ( type === 'list_item' && content[0]?.type !== 'paragraph' )
    return undefined

  if ( type === CODE_BLOCK )
    return cleanCode( content, attrs )

  const children = allowed.includes( 'text' ) ? cleanInline( content ) : content.map( child => cleanContent( child, depth + 1 ))

  if ( !children?.length || children.some( child => !child ))
    return undefined

  const cleaned = cleanAttributes( type!, attrs )

  return { type: type!, ...cleaned && { attrs: cleaned }, content: children as BlockContent[] }

}

/** Every space of code matters, so only what no file should have is taken out. */

function cleanCode( content: BlockContent[], attrs: BlockContent['attrs'] ): BlockContent | undefined {

  const isText = content.every( node => typeof node.text === 'string' )
  const text   = isText ? content.map( node => node.text ).join( '' ).replace( /\r\n?/g, '\n' ).replace( /[^\P{Cc}\n\t]/gu, '' ).replace( /\s+$/, '' ) : ''
  const info   = typeof attrs?.info === 'string' ? cleanWords( attrs.info ) : ''

  return text ? { type: CODE_BLOCK, attrs: { info }, content: [ { type: 'text', text } ] } : undefined

}

function cleanAttributes( type: string, attrs: BlockContent['attrs'] ): BlockContent['attrs'] {

  const { level, order, isLoose } = attrs ?? {}

  switch ( type ) {
    case 'heading':      return { level: isBetween( level, 1, 6 ) ? level : 2 }
    case 'bullet_list':  return { isLoose: isLoose === true }
    case 'ordered_list': return { order: isBetween( order, 0, 999_999 ) ? order : 1, isLoose: isLoose === true }
    default:             return undefined
  }

}

function isBetween( value: unknown, min: number, max: number ): value is number {

  return Number.isInteger( value ) && Number( value ) >= min && Number( value ) <= max

}

function cleanInline( nodes: BlockContent[] ): BlockContent[] | undefined {

  const cleaned = nodes.map( node => {
    const marks = cleanMarks( node.marks )
    return marks && cleanPiece( node, marks )
  })

  if ( cleaned.some( node => !node ))
    return undefined

  return trimInline( cleaned as BlockContent[] )

}

function cleanPiece( node: BlockContent, marks: TextMark[] ): BlockContent | undefined {

  if ( node.type === 'hard_break' )
    return { type: 'hard_break' }

  if ( node.type === 'image' )
    return cleanImage( node, marks )

  if ( node.type === 'locked' )
    return typeof node.attrs?.source === 'string' ? withMarks({ type: 'locked', attrs: { source: node.attrs.source, label: String( node.attrs.label ) } }, marks ) : undefined

  // Control characters and line breaks have no meaning here

  return typeof node.text === 'string' ? withMarks({ type: 'text', text: node.text.normalize().replace( /[\s\p{Cc}]+/gu, ' ' ) }, marks ) : undefined

}

function cleanImage({ attrs }: BlockContent, marks: TextMark[] ): BlockContent | undefined {

  const { src, alt, title } = attrs ?? {}

  if ( !isImageSource( src ))
    return undefined

  return withMarks({ type: 'image', attrs: { src, alt: typeof alt === 'string' ? cleanWords( alt ) : '', title: typeof title === 'string' ? title : null } }, marks )

}

function cleanWords( text: string ) {

  return text.normalize().replace( /[\s\p{Cc}]+/gu, ' ' ).trim()

}

function cleanMarks( marks: unknown ): TextMark[] | undefined {

  const list = ( Array.isArray( marks ) ? marks : []) as TextMark[]

  if ( list.some( mark => !MARKS.includes( mark?.type ) || ( mark.type === 'link' && !isSafeLink( mark.attrs?.href ))))
    return undefined

  // Always in the same order, so the same formatting is written the same way

  return MARKS.flatMap<TextMark>( type => {
    const mark = list.find( item => item.type === type )
    return !mark ? [] : type === 'link' ? [{ type, attrs: { href: mark.attrs!.href, title: typeof mark.attrs!.title === 'string' ? mark.attrs!.title : null } }] : [{ type }] as TextMark[]
  })

}

/** Moves spaces out of formatting, where Markdown can't have them, and drops them at both ends. */

function trimInline( nodes: BlockContent[] ) {

  const pieces = nodes.flatMap<BlockContent>( node => {

    if ( node.type !== 'text' || !node.marks )
      return [ node ]

    const [ , before, text, after ] = node.text!.match( /^( ?)(.*?)( ?)$/ )!

    return [
      { type: 'text', text: before },
      { ...node, text },
      { type: 'text', text: after }
    ]

  }).filter( node => node.type !== 'text' || node.text )

  while ( isBlank( pieces[0] ))
    pieces.shift()

  while ( isBlank( pieces.at( -1 )))
    pieces.pop()

  return pieces.map(( node, index ) => {

    if ( node.type !== 'text' )
      return node

    const isFirst = index === 0 || pieces[index - 1]!.type === 'hard_break'
    const isLast  = index === pieces.length - 1 || pieces[index + 1]!.type === 'hard_break'
    const start   = isFirst ? node.text!.trimStart() : node.text!

    return { ...node, text: isLast ? start.trimEnd() : start }

  }).filter( node => node.type !== 'text' || node.text )

}

/** Lists the addresses of the images in a block. */

export function getImages( content: BlockContent ): string[] {

  return content.type === 'image' ? [ String( content.attrs?.src ) ] : ( content.content ?? [] ).flatMap( getImages )

}

/** Lists the parts of a block that only developers can change, to check that all are still there. */

export function getLockedParts( content: BlockContent | undefined ): string[] {

  if ( content?.type === 'locked' )
    return [ String( content.attrs?.source ) ]

  return ( content?.content ?? [] ).flatMap( getLockedParts )

}
