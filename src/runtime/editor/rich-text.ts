import { looks } from './looks'
import { CODE_BLOCK } from '../shared/code'
import { getAddress } from './images'
import { isSafeLink } from '../shared/links'
import { getFileName } from '../shared/code'
import { getImageSize } from '../shared/images'
import { Schema, DOMParser } from 'prosemirror-model'
import { Plugin, Selection, TextSelection, NodeSelection } from 'prosemirror-state'

import type { BlockContent } from '../types'
import type { Node, NodeSpec, TagParseRule } from 'prosemirror-model'
import type { Command, EditorState } from 'prosemirror-state'

/** Stands for a block that only a developer can change. Same name as on the server. */

export const LOCKED_BLOCK = 'locked_block'

/** What a paragraph can be, by the name of its button. */

export type BlockKind = 'paragraph' | `heading-${number}` | 'bullet_list' | 'ordered_list' | 'blockquote'

const list = ( tag: 'ol' | 'ul' ): NodeSpec => ({
  attrs:    { isLoose: { default: false }, ...tag === 'ol' && { order: { default: 1 } } },
  group:    'list',
  content:  'list_item+',
  parseDOM: [ { tag } ],
  toDOM:    node => [ tag, { ...looks[tag], ...node.attrs.order > 1 && { start: node.attrs.order }, ...!node.attrs.isLoose && { 'data-tight': '' } }, 0 ]
})

/** What owners can write. Elements get the look they have on the page. */

export const schema = new Schema({
  nodes: {
    doc:          { content: '( block | list )+' },
    paragraph:    { group: 'block', content: 'inline*', parseDOM: [ { tag: 'p' } ], toDOM: () => [ 'p', looks.p ?? {}, 0 ] },
    heading:      {
      attrs:    { level: { default: 2 } },
      group:    'block',
      content:  '( text | image | locked )*',

      // The page's title is not part of the text, and more than three levels are hard to tell apart

      parseDOM: [ 1, 2, 3, 4, 5, 6 ].map( level => ({ tag: `h${level}`, attrs: { level: Math.min( Math.max( level, 2 ), 4 ) } })),
      toDOM:    node => [ `h${node.attrs.level}`, looks[`h${node.attrs.level}`] ?? {}, 0 ]
    },
    blockquote:   { group: 'block', content: 'paragraph+', parseDOM: [ { tag: 'blockquote' } ], toDOM: () => [ 'blockquote', looks.blockquote ?? {}, 0 ] },

    // Its own colours are put on top (see code-blocks.ts)

    [CODE_BLOCK]: {
      code:     true,
      attrs:    { info: { default: '' } },
      group:    'block',
      marks:    '',
      content:  'text*',
      defining: true,
      parseDOM: [ { tag: 'pre', preserveWhitespace: 'full' } ],
      toDOM:    ({ attrs }) => [ 'pre', { ...looks.pre, 'spellcheck': 'false', 'data-name': getFileName( attrs.info ) || null }, [ 'code', 0 ] ]
    },

    list_item:    { content: 'paragraph ( paragraph | list )*', defining: true, parseDOM: [ { tag: 'li' } ], toDOM: () => [ 'li', looks.li ?? {}, 0 ] },
    bullet_list:  list( 'ul' ),
    ordered_list: list( 'ol' ),
    text:         { group: 'inline' },
    hard_break:   { group: 'inline', inline: true, selectable: false, parseDOM: [ { tag: 'br' } ], toDOM: () => [ 'br' ] },

    // Only images that were copied here are pasted. The ones of other websites have to be uploaded.

    image:        {
      attrs:     { src: {}, alt: { default: '' }, title: { default: null } },
      group:     'inline',
      inline:    true,
      draggable: true,
      parseDOM:  [{ tag: 'img[data-alchemy-image]', getAttrs: element => ({ src: element.dataset.alchemyImage, alt: element.getAttribute( 'alt' ) ?? '', title: element.getAttribute( 'title' ) }) }],
      toDOM:     ({ attrs }) => [ 'img', { ...getImageSize( attrs.src ), ...looks.img, 'src': getAddress( attrs.src ), 'alt': attrs.alt, 'title': attrs.title, 'data-alchemy-image': attrs.src } ]
    },

    // A table, a component and so on. The editor shows what is on the page.

    [LOCKED_BLOCK]: { atom: true, attrs: { key: {} }, group: 'block', toDOM: () => [ 'div' ] },

    // A small part of a developer inside a text, such as a footnote. It is shown, but stays as it is.

    locked:       {
      atom:   true,
      attrs:  { label: {}, source: {} },
      group:  'inline',
      inline: true,
      toDOM:  node => [ 'span', { class: 'alchemy-locked-part', title: 'Only a developer can change this' }, String( node.attrs.label ) ]
    }
  },
  marks: {
    link:   {
      attrs:     { href: {}, title: { default: null } },
      inclusive: false,
      parseDOM:  [{
        tag:      'a[href]',
        getAttrs: element => isSafeLink( element.getAttribute( 'href' )) && { href: element.getAttribute( 'href' ), title: element.getAttribute( 'title' ) }
      }],
      toDOM:     mark => [ 'a', { ...looks.a, href: mark.attrs.href, title: mark.attrs.title }, 0 ]
    },
    strong: { parseDOM: [ { tag: 'strong' }, { tag: 'b' } ], toDOM: () => [ 'strong', looks.strong ?? {}, 0 ] },
    em:     { parseDOM: [ { tag: 'em' }, { tag: 'i' } ], toDOM: () => [ 'em', looks.em ?? {}, 0 ] }
  }
})

/** Reads pasted text for a field, which has no headings, quotes and code. Their words become paragraphs. */

export const simpleParser = new DOMParser( schema, [
  { tag: 'h1, h2, h3, h4, h5, h6, pre', node: 'paragraph' },
  ...DOMParser.fromSchema( schema ).rules.filter( rule => ![ 'heading', 'blockquote', CODE_BLOCK ].includes( String(( rule as TagParseRule ).node )))
])

// ---- [ KINDS ]

/** Finds the paragraphs, lists and so on that are selected, as positions between them. */

function findBlocks({ doc, selection }: EditorState ) {

  const from = selection.$from.index( 0 )
  const to   = Math.max( from + 1, selection.$to.depth ? selection.$to.indexAfter( 0 ) : selection.$to.index( 0 ))

  return Array.from({ length: to - from }, ( _, index ) => doc.child( from + index ))

}

/** Names the kind of what is selected. Undefined when there are several. */

export function getKind( state: EditorState ) {

  const kinds = new Set( findBlocks( state ).map(({ type, attrs }) => type === schema.nodes.heading ? `heading-${attrs.level}` : type.name ))

  return kinds.size === 1 ? [ ...kinds ][0] as BlockKind | typeof CODE_BLOCK : undefined

}

/** Turns what is selected into another kind, such as paragraphs into a list. All of the text stays. */

export function convertTo( kind: BlockKind ): Command {

  return ( state, dispatch ) => {

    const blocks = findBlocks( state )

    if ( getKind( state ) === kind || blocks.some( block => [ CODE_BLOCK, LOCKED_BLOCK ].includes( block.type.name )))
      return false

    const { doc, selection } = state

    const texts = blocks.flatMap( findTexts )
    const start = selection.$from.posAtIndex( selection.$from.index( 0 ), 0 )
    const end   = start + blocks.reduce(( size, block ) => size + block.nodeSize, 0 )
    const nodes = createBlocks( kind, blocks, texts )

    const transaction = state.tr.replaceWith( start, end, nodes )

    // The cursor stays at the same letter

    const place = ( position: number ) => {

      const before = [] as number[]
      const after  = [] as number[]

      doc.nodesBetween( start, end, ( node, at ) => void ( node.isTextblock && before.push( at + 1 )))
      transaction.doc.nodesBetween( start, start + nodes.reduce(( size, node ) => size + node.nodeSize, 0 ), ( node, at ) => void ( node.isTextblock && after.push( at + 1 )))

      const index = Math.max( 0, before.findLastIndex( at => at <= position ))

      return Math.min(( after[index] ?? start ) + position - ( before[index] ?? position ), transaction.doc.content.size )

    }

    const { $from, $to } = { $from: transaction.doc.resolve( place( selection.from )), $to: transaction.doc.resolve( place( selection.to )) }

    dispatch?.( transaction.setSelection( TextSelection.between( $from, $to )).scrollIntoView())

    return true

  }

}

function createBlocks( kind: BlockKind, blocks: Node[], texts: Node[] ) {

  const { heading, paragraph, blockquote, list_item: item } = schema.nodes

  // A heading has no line breaks

  if ( kind.startsWith( 'heading' ))
    return texts.map( text => heading!.create({ level: Number( kind.slice( -1 )) }, text.content.content.map( node => node.type.name === 'hard_break' ? schema.text( ' ' ) : node )))

  const paragraphs = texts.map( text => paragraph!.create( null, text.content ))

  if ( kind === 'paragraph' )
    return paragraphs

  if ( kind === 'blockquote' )
    return [ blockquote!.create( null, paragraphs ) ]

  // From one kind of list to the other, the lists inside stay

  const isList = blocks.every( block => block.type.name.endsWith( '_list' ))
  const items  = isList ? blocks.flatMap( block => block.content.content ) : paragraphs.map( text => item!.create( null, text ))

  return [ schema.nodes[kind]!.create({ isLoose: isList && Boolean( blocks[0]!.attrs.isLoose ) }, items ) ]

}

function findTexts( node: Node ): Node[] {

  return node.isTextblock ? [ node ] : node.content.content.flatMap( findTexts )

}

/** Adds an empty paragraph next to code or a developer's part, where Enter doesn't start one. */

export function addParagraph( isBefore: boolean ): Command {

  return ({ tr, selection }, dispatch ) => {

    const { $from } = selection

    const isCode   = $from.parent.type.name === CODE_BLOCK
    const position = isCode ? isBefore ? $from.before() : $from.after() : isBefore ? selection.from : selection.to

    if ( !isCode && !( selection instanceof NodeSelection ))
      return false

    tr.insert( position, schema.nodes.paragraph!.create())
    dispatch?.( tr.setSelection( TextSelection.create( tr.doc, position + 1 )).scrollIntoView())

    return true

  }

}

// ---- [ IMAGES ]

export interface ImageAttributes {
  src: string
  alt: string
}

/** Finds the image that is selected. */

export function getSelectedImage({ selection }: EditorState ) {

  return selection instanceof NodeSelection && selection.node.type === schema.nodes.image ? selection.node : undefined

}

/** Changes the selected image, or adds one below the paragraph or list at the cursor. */

export function setImage({ src, alt }: ImageAttributes ): Command {

  return ( state, dispatch ) => {

    const { tr, selection } = state
    const { image, paragraph } = schema.nodes
    const current = getSelectedImage( state )

    if ( current ) {

      // What a developer wrote next to the old image says nothing about a new one

      const title = src === current.attrs.src ? current.attrs.title : null

      tr.setNodeMarkup( selection.from, undefined, { src, alt, title }, current.marks )
      dispatch?.( tr.setSelection( NodeSelection.create( tr.doc, selection.from )))

      return true

    }

    const { $from } = selection
    const isEmpty   = $from.depth === 1 && $from.parent.type === paragraph && !$from.parent.content.size
    const start     = isEmpty ? $from.before( 1 ) : $from.depth ? $from.after( 1 ) : selection.to
    const picture   = paragraph!.create( null, image!.create({ src, alt }))

    // Below it is room to go on writing. An empty paragraph is not saved.

    tr.replaceWith( start, isEmpty ? $from.after( 1 ) : start, [ picture, paragraph!.create() ])
    dispatch?.( tr.setSelection( TextSelection.create( tr.doc, start + picture.nodeSize + 1 )).scrollIntoView())

    return true

  }

}

// ---- [ PROTECTION ]

/** Refuses every change that would remove, copy or move a developer's part. */

export function protectLockedParts( onRefused: () => void ) {

  return new Plugin({
    filterTransaction( transaction, state ) {

      const isAllowed = !transaction.docChanged || findLocked( transaction.doc ) === findLocked( state.doc )

      if ( !isAllowed )
        onRefused()

      return isAllowed

    }
  })

}

/** Lists a developer's parts in a text, as one value to compare. */

function findLocked( document: Node ) {

  const parts = [] as string[]

  document.descendants( node => {
    if ( node.type === schema.nodes.locked || node.type.name === LOCKED_BLOCK )
      parts.push( String( node.attrs.source ?? node.attrs.key ))
  })

  return parts.join( '\0' )

}

/**
 * Finds some words, a picture or a link in a text, to select it.
 *
 * @param cue The words, or the address of the picture or link. Without it, the text is opened at its start.
 * @param index How often the same words come before
 */

export function findCue( doc: Node, cue?: string, index = 0 ): Selection {

  let found: Selection | undefined
  let left = index

  doc.descendants(( node, position ) => {

    if ( found || !cue )
      return false

    if ( node.type === schema.nodes.image && node.attrs.src === cue )
      found = NodeSelection.create( doc, position )

    if ( node.marks.some( mark => mark.type === schema.marks.link && mark.attrs.href === cue ))
      found = TextSelection.create( doc, position, position + node.nodeSize )

    // Words can go on in the next part, when some of them are bold

    const text = node.isTextblock ? node.textBetween( 0, node.content.size, undefined, '\ufffc' ) : ''

    let start = text.indexOf( cue )

    for ( ; start >= 0 && left; left-- )
      start = text.indexOf( cue, start + cue.length )

    if ( start >= 0 )
      found = TextSelection.create( doc, position + 1 + start, position + 1 + start + cue.length )

    return !found

  })

  return found ?? Selection.atStart( doc )

}
