import remarkEmoji from 'remark-emoji'

import { addColors } from './code-colors'
import { createHash } from 'node:crypto'
import { createMarkdownParser } from '@nuxtjs/mdc/runtime'

import type { Root } from 'mdast'
import type { PageNode } from '../../types'
import type { Block } from './markdown'

/** What Nuxt Content makes of a Markdown text. */

export interface RenderedText {
  toc?:         unknown
  body:         PageNode
  title:        string
  description:  string
}

/** Tells the editor which element on the page belongs to which block. */

export const BLOCK_ATTRIBUTE = 'data-alchemy-block'

const CACHE_SIZE = 500

const cache = new Map<string, Promise<RenderedText>>()

/**
 * Turns a text into what Nuxt Content would store for it, with the project's own plugins.
 *
 * @param blocks Marks the elements of these blocks, for the editor
 * @param built The page in the running build. It has the colours of code.
 */

export async function renderText( text: string, { built, blocks }: { built?: unknown, blocks?: Block[] } = {}) {

  const names    = blocks?.map( block => block.key ).join() ?? ''
  const key      = createHash( 'sha256' ).update( `${names}\n${text}` ).digest( 'hex' )
  const known    = cache.get( key ) ?? parseText( text, blocks )

  // The latest used is the last one, so the first one goes when there are too many

  cache.delete( key )
  cache.set( key, known )

  if ( cache.size > CACHE_SIZE )
    cache.delete( cache.keys().next().value! )

  const rendered = await known.catch( error => {
    cache.delete( key )
    throw error
  })

  return { ...rendered, body: { ...rendered.body, children: addColors( rendered.body.children ?? [], readNodes( built )) } }

}

async function parseText( text: string, blocks: Block[] = [] ): Promise<RenderedText> {

  const parse = await createMarkdownParser({
    highlight: false,
    remark:    {
      plugins: {
        'remark-emoji': { instance: remarkEmoji },
        'alchemy':      { instance: () => ( root: Root ) => markBlocks( root, blocks ) }
      }
    }
  })

  const { toc, data, body } = await parse( text )

  return { toc, body: body as PageNode, title: String( data.title ?? '' ), description: String( data.description ?? '' ) }

}

function markBlocks( root: Root, blocks: Block[] ) {

  const keys = new Map( blocks.map( block => [ block.start, block.key ]))

  for ( const node of root.children ) {

    const key  = keys.get( node.position?.start.offset ?? -1 )
    const data = ( node.data ?? {}) as { hProperties?: object }

    if ( key )
      node.data = { ...data, hProperties: { ...data.hProperties, [BLOCK_ATTRIBUTE]: key } } as object

  }

}

// ---- [ BUILT PAGES ]

type CompactNode = string | [ tag: string, props: Record<string, unknown>, ...children: CompactNode[] ]

/** Reads the nodes of a built page, which Nuxt Content stores in a compact form. */

function readNodes( body: unknown ): PageNode[] {

  const { value, children } = ( body ?? {}) as { value?: CompactNode[], children?: PageNode[] }

  return Array.isArray( value ) ? value.map( expandNode ) : children ?? []

}

function expandNode( node: CompactNode ): PageNode {

  if ( typeof node === 'string' )
    return { type: 'text', value: node }

  const [ tag, props, ...children ] = node

  return { tag, props, type: 'element', children: children.map( expandNode ) }

}
