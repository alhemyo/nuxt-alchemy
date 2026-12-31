import { getEditor } from './session'
import { hasOwnSeo, withoutWords } from './page-seo'
import { getSettings } from './settings'
import { applyText } from './texts'
import { applyDrafts } from './drafts'
import { isHidden, PUBLISHED_FIELD, hasPublishedSwitch } from './visibility'
import { hideGenerated, showGenerated } from './generated'
import { getField, setField } from '../../shared/fields'
import { getPagePath } from './page-ids'
import { queryCollection } from '@nuxt/content/server'
import { addRendered, hasMarkdown } from './rendered'
import { createPageDocument } from './page-document'
import { createError } from 'h3'
import { VISITOR, findReader } from './readers'
import { addItemIds, addItemReferences } from './lists'
import { applyPublished, getPublishedValues } from './published'
import { forgetPage, getPageState, getCreatedIds } from './page-state'

import {
  hasDrafts,
  pickFields,
  fillMissing,
  startTranslation
} from './translations'

import {
  translateId,
  getPagePaths,
  findCollection,
  getMainCollection,
  getEditableCollection
} from './collections'

import type { Reader } from './readers'
import type { H3Event } from 'h3'
import type { Collections } from '@nuxt/content'
import type { WithGenerated } from './generated'

import type {
  DocumentRef,
  EditableName,
  EditableDocument,
  EditableCollection,
  EditableCollections
} from '../../types'

interface DocumentOptions {
  /** Page path, for collections that hold more than one document. */
  path?:   string
  /** Language of the page. What isn't translated yet comes from the main language. */
  locale?: string
  /** Also returns a page whose `published` is off, such as on a test site. What to do with it is up to you. */
  withHidden?: boolean
}

export type ContentDocument = Record<string, unknown> & { id: string }

/** One page or data file, before anything that changed since the build is added. */

export interface DocumentParts {
  /** Who asks. Without it, the document is prepared for a visitor. */
  reader?:     Reader
  /** The collection of the language asked for. */
  collection:  EditableCollection
  /** The document in the main language, for a translation. */
  original?:   ContentDocument | null
  /** The document itself. Missing when it isn't translated yet. */
  published?:  ContentDocument | null
  /** Whether it is one of many, so the page isn't about it. */
  isListed?:   boolean
  /** Whether visitors get pages that aren't published too. */
  withHidden?: boolean
}

/**
 * Loads a document on the server, for projects that serve content through their own endpoints.
 *
 * Editors get it with their drafts. Two rules for such an endpoint:
 * - Pass `$alchemy` on when reshaping the document, or its fields can't be edited.
 * - Don't call this inside `defineCachedFunction`, which would store an editor's drafts for everyone.
 *
 * @returns null when the document does not exist
 */

export async function getEditableDocument<K extends EditableName>( event: H3Event, name: K, options: DocumentOptions = {}): Promise<EditableDocument<EditableCollections[K]> | null> {

  const reader     = findReader( event )
  const collection = findCollection( name, options.locale )
  const main       = getMainCollection( collection )
  const published  = await findDocument( event, collection, reader.withDrafts, options.path )
  const original   = main && await findOriginal( event, main, collection, published, reader.withDrafts, options.path )

  return await prepareDocument({ reader, original, published, collection, withHidden: options.withHidden }) as EditableDocument<EditableCollections[K]> | null

}

/** Loads a document that is already on the page, whatever its address is. */

export async function getDocumentByReference( event: H3Event, { id, collection: name }: DocumentRef ) {

  const reader     = findReader( event )
  const collection = getEditableCollection( name )
  const main       = getMainCollection( collection )
  const originalId = main && translateId( id, collection, main )

  const [ published, original ] = await Promise.all([
    findById( event, collection, id, reader.withDrafts ),
    originalId ? findById( event, main, originalId, reader.withDrafts ) : undefined
  ])

  return prepareDocument({ reader, original, published, collection })

}

/**
 * Adds what was published since the build, the main language where a translation is missing, and drafts
 * for those who may see them.
 *
 * @returns null when there is no document in any language, or only editors may see it
 */

export async function prepareDocument({ original, isListed, published, collection, withHidden, reader = VISITOR }: DocumentParts ): Promise<object | null> {

  const main = getMainCollection( collection )
  const id   = published?.id ?? ( original && main && translateId( original.id, main, collection ))

  if ( !id )
    return null

  const reference = { id, collection: collection.name }

  const { canEdit: mayEdit, isPreview, withDrafts } = reader

  const isDeleted = ( mayEdit || isPreview ) && getPageState( reference, withDrafts ).isDeleted

  if ( isPreview && isDeleted )
    return null

  // A deleted page can only be brought back. With a preview link, a hidden page opens, but isn't listed.

  const canEdit = mayEdit && !isDeleted
  const seesAll = mayEdit || withHidden || ( isPreview && !isListed )

  const values  = getPublishedValues( reference )

  // Markdown in a field is shown as a part of the page, not as it is in the file

  const finish = async ( document: object ) => {
    const generated = showGenerated( document )
    await ( hasMarkdown( collection ) && addRendered( document, collection ))
    return { document, generated }
  }

  if ( !mayEdit && !withDrafts && !original && !values.length )
    return !seesAll && isHidden( published!, collection ) ? null : ( await finish( published! )).document

  /** Prepares one language, with its drafts for those who may see them. */

  const prepare = async ( document: object, from: EditableCollection, documentId: string, isInBuild = true ) => {

    const place  = { id: documentId, collection: from.name }
    const result = addItemIds( structuredClone( document ), from )

    await applyText( result as Record<string, unknown>, place, withDrafts )
    applyPublished( result, from === collection ? values : getPublishedValues( place ), place, from, isInBuild )

    return withDrafts ? applyDrafts( result, place, from ) : result

  }

  const source = original ? await prepare( original, main!, original.id ) : undefined

  if ( source && !seesAll && isHidden( source, main! ))
    return null

  // Nothing is translated yet, so the page stays as it is in the main language

  const isUntouched = !published && !values.length && !( withDrafts && hasDrafts( reference ))

  if ( isUntouched && !mayEdit )
    return ( await finish( hasOwnSeo( collection ) ? withoutWords( source! ) : source! )).document

  const document = await prepare( published ?? startTranslation( original!, collection, isUntouched ), collection, id, Boolean( published ))

  if ( !source && !seesAll && isHidden( document, collection ))
    return null

  // A page without a text of its own shows the one of the main language

  if ( source && 'body' in source && isEmptyText( document ))
    Object.assign( document, { body: source.body })

  // One switch counts for all languages, so a translation never says something else

  if ( source && hasPublishedSwitch( main! ))
    setField( document, PUBLISHED_FIELD, getField( source, PUBLISHED_FIELD ))

  const missing  = source ? fillMissing( document, source, collection ) : []

  // A description made from the page's own text is better than one in another language

  if ( source )
    Object.assign( document, { $generated: { ...( source as WithGenerated ).$generated, ...( document as WithGenerated ).$generated } })

  const { generated } = await finish( document )

  if ( !canEdit )
    return document

  const fields = source && pickFields( source, collection )
  const place  = { ...reference, ...isListed && { isListed }, ...getSettings().settings.includes( collection.name ) && { isShared: true } }

  addItemReferences( document, place, collection, { missing, original: fields })

  return Object.assign( document, { $alchemy: { ...place, ...generated.length && { generated }, ...fields && { missing, original: fields } } })

}

function isEmptyText( document: object ) {

  const { value, children } = (( document as { body?: unknown }).body ?? {}) as { value?: unknown[], children?: unknown[] }

  return !( value ?? children )?.length

}

/** Finds a document by its address. Data has none, so the first one counts. */

export async function findDocument( event: H3Event, collection: EditableCollection, withDrafts: boolean, path?: string ) {

  const query = queryCollection( event, collection.name as keyof Collections )
  const paths = path ? getPagePaths( path, collection ) : []

  if ( path )
    query.where( 'path' as never, 'IN', paths )

  const built = await query.first() as ContentDocument | null

  if ( built )
    return isInUse({ id: built.id, collection: collection.name }, withDrafts ) ? hideGenerated( built ) : null

  // Only editors make pages that no build has

  const id = path && collection.hasPages && getCreatedIds( collection.name, withDrafts ).find( item => paths.includes( getPagePath( item )))

  return id ? findById( event, collection, id, withDrafts ) : null

}

/** Tells whether a page of the build still counts, and drops what was stored about it when it was new. */

export function isInUse( reference: DocumentRef, withDrafts: boolean ) {

  const { isGone, created } = getPageState( reference, withDrafts )

  if ( created )
    forgetPage( reference )

  return !isGone

}

export async function findById( event: H3Event, collection: EditableCollection, id: string, withDrafts: boolean ) {

  const reference = { id, collection: collection.name }
  const built     = await queryCollection( event, collection.name as keyof Collections ).where( 'id' as never, '=', id ).first() as ContentDocument | null

  if ( built )
    return isInUse( reference, withDrafts ) ? hideGenerated( built ) : null

  const { created } = getPageState( reference, withDrafts )

  return created ? createPageDocument( id, created.source, collection ) : null

}

/** Finds a document in the main language: the one a translation belongs to, or the one at the same address. */

async function findOriginal( event: H3Event, main: EditableCollection, collection: EditableCollection, translation: ContentDocument | null, withDrafts: boolean, path?: string ) {

  if ( !translation )
    return findDocument( event, main, withDrafts, path )

  const id = translateId( translation.id, collection, main )

  return id ? findById( event, main, id, withDrafts ) : null

}

/**
 * Loads a document as visitors see it, but with an id for every item of its lists. A page that isn't
 * translated yet has no fields.
 */

export async function getPublishedDocument( event: H3Event, reference: DocumentRef ) {

  const collection = getEditableCollection( reference.collection )
  const document   = await findBuiltDocument( event, reference )

  applyPublished( document.content, getPublishedValues( reference ), reference, collection, document.isInBuild )

  return document.content

}

/** Tells whether the main language has an item, which can then be translated. Drafts count too. */

export async function hasOriginalItem( event: H3Event, reference: DocumentRef, field: string ) {

  const collection = getEditableCollection( reference.collection )
  const main       = getMainCollection( collection )
  const id         = main && translateId( reference.id, collection, main )

  if ( !id )
    return false

  const place    = { id, collection: main.name }
  const document = applyDrafts( await getPublishedDocument( event, place ), place, main )

  return getField( document, field ) !== undefined

}

/**
 * Loads a document from the running build, without what was published since. A page that isn't
 * translated yet has no fields. One that no build has yet is what it was when it was made.
 */

export async function findBuiltDocument( event: H3Event, reference: DocumentRef ) {

  const collection = getEditableCollection( reference.collection )
  const withDrafts = Boolean( getEditor( event ))

  if ( getPageState( reference, withDrafts ).isDeleted )
    throw createError({ statusCode: 409, message: 'This page is deleted. Undo that to change it.' })

  const document = await findById( event, collection, reference.id, withDrafts )

  if ( document )
    return { content: addItemIds( structuredClone( document ) as object, collection ), isInBuild: true }

  // Only for a page that exists in the main language

  const main       = getMainCollection( collection )
  const originalId = main && translateId( reference.id, collection, main )

  if ( !originalId || !await findById( event, main, originalId, withDrafts ))
    throw createError({ statusCode: 404, message: 'This content no longer exists.' })

  return { content: {}, isInBuild: false }

}
