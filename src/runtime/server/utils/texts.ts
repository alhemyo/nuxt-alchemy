import { findText } from './page-text'
import { getField } from '../../shared/fields'
import { readYaml } from './yaml'
import { getEditor } from './session'
import { readColors } from './code-colors'
import { CODE_BLOCK } from '../../shared/code'
import { hasText, findBlocks } from './markdown'
import { TEXT_FIELD, getPublishedValues } from './published'
import { createError } from 'h3'
import { getFieldKind } from './definitions'
import { getVersion } from './text-edits'
import { findFieldSchema } from './schema'
import { getPublishedDocument } from './document'
import { findDraft, applyDrafts } from './drafts'
import { renderText, BLOCK_ATTRIBUTE } from './render'
import { isHidden, readDocument } from './text-changes'
import { translateId, getMainCollection, getEditableCollection } from './collections'

import type { Generated } from './generated'
import type { H3Event } from 'h3'
import type { Block } from './markdown'
import type { PageNode, CodeColors, DocumentRef, EditableText, EditableSource } from '../../types'

type PageDocument = Record<string, unknown>

type FieldRef = DocumentRef & { field: string }

/** A Markdown text as an editor sees it: the one of a page, or a field. */

export interface CurrentText {
  text:      string
  /** What is stored for the editor, or null when there is nothing yet. */
  stored:    string | null
  /** The text visitors see, or null when there is none. In a translation, only its own. */
  published: string | null
  /** False for a translation that still shows the main language. */
  isOwn:     boolean
}

/**
 * Puts the text of a Markdown page in place of the built one, when it changed since. This includes drafts,
 * for editors only.
 */

export async function applyText( document: PageDocument, reference: DocumentRef, withDrafts: boolean ) {

  const { sources } = getEditableCollection( reference.collection )

  // Only pages have a text. On most of them, it is the one in the build, and nothing has to be read.

  const isPage      = sources.some(( source: EditableSource ) => source.asset )
  const draft       = isPage && withDrafts ? readDraft( reference ) : undefined
  const isPublished = isPage && getPublishedValues( reference ).some( item => item.field === TEXT_FIELD )

  if ( draft === undefined && !isPublished )
    return

  const page = await findText( reference, withDrafts )

  const text  = draft ?? page?.text

  if ( !page || text === undefined || text === page.built || ( !page.isOwn && !hasText( draft )))
    return

  const { toc, body, title, description } = await renderText( text, { built: document.body })

  document.body = { ...body, toc }

  // Without them in the file, Nuxt Content takes both from the start of the text

  const fields = readYaml( page.file?.fields ?? '' ) ?? {}

  document.$generated = {
    ...document.$generated as Generated | undefined,
    ...Boolean( title && !fields.title ) && { title },
    ...Boolean( description && !fields.description ) && { description }
  }

}

function readDraft( reference: DocumentRef ) {

  const value = findDraft({ ...reference, field: TEXT_FIELD })?.value

  return typeof value === 'string' ? value : undefined

}

// ---- [ EDITING ]

/** Finds the text that an editor is about to change, or refuses a field that has none. */

export async function findCurrentText( event: H3Event, { id, field, collection }: FieldRef ): Promise<CurrentText> {

  const reference  = { id, collection }
  const withDrafts = Boolean( getEditor( event ))

  if ( field === TEXT_FIELD ) {

    const page = await findText( reference, withDrafts )

    if ( !page )
      throw createError({ statusCode: 404, message: 'This page has no text that can be edited.' })

    const draft = withDrafts ? readDraft( reference ) : undefined

    // A translation that was emptied shows the main language again

    const isOwn = draft === undefined ? page.isOwn : hasText( draft ) || !hasText( page.original )

    return { isOwn, text: isOwn ? draft ?? page.text : page.original!, stored: draft ?? page.text, published: page.text }

  }

  const own  = getEditableCollection( collection )
  const main = getMainCollection( own )

  if ( getFieldKind( findFieldSchema( own.schema, field )) !== 'markdown' )
    throw createError({ statusCode: 400, message: 'This field can\'t be edited here.' })

  const originalId = main && translateId( id, own, main )

  const published = await read( reference, false )
  const value     = withDrafts ? await read( reference, true ) : published
  const original  = originalId && value === null ? await read({ id: originalId, collection: main.name }, withDrafts ) : null

  return { published, stored: value, text: value ?? original ?? '', isOwn: value !== null || original === null }

  async function read( place: DocumentRef, isDraft: boolean ) {

    const document = await getPublishedDocument( event, place )
    const current  = getField( isDraft ? applyDrafts( document, place, getEditableCollection( place.collection )) : document, field )

    return typeof current === 'string' ? current : null

  }

}

/** Prepares a text for the editor. */

export async function describeText( text: string, isOwn: boolean, built?: unknown ): Promise<EditableText> {

  const blocks   = findBlocks( text )
  const { body } = await renderText( text, { built, blocks })

  return {
    ...findShown( body.children ?? [], blocks ),
    doc:            readDocument( blocks ),
    version:        getVersion( text ),
    isUntranslated: !isOwn
  }

}

/**
 * Finds what the parts of a developer look like on the page, and the colours of code.
 *
 * Code and raw HTML don't say which block they came from. They are between two that do.
 */

function findShown( nodes: PageNode[], blocks: Block[] ) {

  const locked = {} as Record<string, PageNode[]>
  const rest   = [] as PageNode[]
  const code   = new Map<string, PageNode>()

  let position = -1

  for ( const node of nodes ) {

    const name = node.props?.dataAlchemyBlock ?? node.props?.[BLOCK_ATTRIBUTE]
    const own  = blocks.findIndex( block => block.key === name )

    if ( own !== -1 )
      position = own

    const next  = own === -1 ? blocks.findIndex(( block, index ) => index > position && !isHidden( block )) : own
    const block = blocks[next]

    if ( isAppended( node ) || !block )
      rest.push( node )
    else if ( !block.content )
      ( locked[block.key] ??= [] ).push( node )
    else if ( node.tag === 'pre' )
      code.set( block.key, node )

    // The next one without a name belongs to the block after this one

    if ( own === -1 && block && ( !block.content || node.tag === 'pre' ) && node.type !== 'text' && !isAppended( node ))
      position = next

  }

  const colors = blocks
    .filter( block => block.content?.type === CODE_BLOCK )
    .map<CodeColors>( block => readColors( code.get( block.key ), block.content!.content![0]!.text! ))

  return { rest, colors, locked }

}

/** Footnotes and the colours of code come after the text, wherever they are used. */

function isAppended({ tag, props }: PageNode ) {

  return tag === 'style' || ( tag === 'section' && ( props?.dataFootnotes !== undefined || props?.['data-footnotes'] !== undefined ))

}
