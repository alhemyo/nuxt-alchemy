/// <reference path="../../virtual.d.ts" />

import { getSettings } from './settings'
import { collections } from '#alchemy/collections'
import { hasPublishedSwitch } from './visibility'
import { getEditableDocument, getDocumentByReference } from './document'
import { translateId, getMainCollection, getEditableCollection } from './collections'

import type { H3Event } from 'h3'
import type { DocumentRef, EditableName, PageVisibility, EditableSource, EditableDocument } from '../../types'

export type PageDocument = EditableDocument<Record<string, unknown>>

/**
 * Finds the content behind the page an editor has open: the page at its address, and data that is shown
 * on it. The settings have a panel of their own.
 */

export async function findPageDocuments( event: H3Event, path: string, locale: string | undefined, shown: DocumentRef[] ) {

  const { settings } = getSettings( event )

  const editable = collections.filter( item => !settings.includes( item.name ))
  const pages    = editable.filter( item => !item.main && item.sources.some(( source: EditableSource ) => source.asset ))
  const known    = shown.filter( reference => editable.some( item => item.name === reference.collection ))

  const [ own, others ] = await Promise.all([
    Promise.all( pages.map( item => getEditableDocument( event, ( item.group ?? item.name ) as EditableName, { path, locale }))),
    Promise.all( known.map( reference => getDocumentByReference( event, reference )))
  ]) as [ ( PageDocument | null )[], ( PageDocument | null )[] ]

  // A page is often found both ways. One that is deleted has no reference, and can't be changed.

  const [ ownKeys, found ] = [ own, [ ...own, ...others ] ].map( documents => new Map( documents.flatMap( document => document?.$alchemy ? [[ `${document.$alchemy.collection}/${document.$alchemy.id}`, document ] as const ] : [] ))) as [ Map<string, PageDocument>, Map<string, PageDocument> ]

  // Its text is edited on the page

  return [ ...found ].map(([ key, { body: _, ...document } ]) => {
    const { name, group } = getEditableCollection( document.$alchemy!.collection )
    return { document, name: group ?? name, isOwn: ownKeys.has( key ), visibility: findVisibility( document ) }
  })

}

/** Finds the switch that decides if visitors see a page. It is the one of the main language. */

function findVisibility( document: Omit<PageDocument, 'body'> ): PageVisibility | undefined {

  const { id, original, collection: name } = ( document as PageDocument ).$alchemy!

  const collection = getEditableCollection( name )
  const main       = getMainCollection( collection ) ?? collection

  if ( !hasPublishedSwitch( main ))
    return undefined

  // Without an original, a page exists in this language only

  const isOwn = !original || main === collection
  const value = ( isOwn ? document : original ).published

  return {
    id:          isOwn ? id : translateId( id, collection, main )!,
    collection:  isOwn ? name : main.name,
    isPublished: typeof value === 'boolean' ? value : undefined
  }

}
