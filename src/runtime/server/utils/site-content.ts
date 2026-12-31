/// <reference path="../../virtual.d.ts" />

import { isHidden } from './visibility'
import { TEXT_FIELD } from './published'
import { collections } from '#alchemy/collections'
import { getOriginal } from '../../shared/translation'
import { getSettings } from './settings'
import { getPagePaths } from './collections'
import { findCurrentText } from './texts'
import { getEditableDocuments } from './documents'

import type { H3Event } from 'h3'
import type { ContentPage, EditableName, EditableSource, EditableDocument, EditableCollection } from '../../types'

export type Document = EditableDocument<Record<string, unknown>>

/** The content of one collection, in one language. */

export interface LoadedCollection {
  /** The collection in the main language. */
  main:       EditableCollection
  locale?:    string
  documents:  Document[]
  collection: EditableCollection
}

/**
 * Loads everything that can be edited on the site, in all languages, as the editor sees it.
 *
 * @param name Loads only this collection
 */

export async function loadSite( event: H3Event, name?: string ) {

  const { settings } = getSettings( event )

  const editable = collections.filter( item => ( item.isPage || settings.includes( item.name )) && ( name === undefined || item.name === name ))

  return Promise.all( editable.map( collection => load( event, collection )))

}

async function load( event: H3Event, collection: EditableCollection ): Promise<LoadedCollection> {

  const main      = collections.find( item => item.name === collection.main ) ?? collection
  const documents = await getEditableDocuments( event, ( collection.group ?? collection.name ) as EditableName, { locale: collection.locale }) as unknown as Document[]

  return {
    main,
    collection,
    locale:    collection.locale,
    documents: documents.filter( document => document.$alchemy )
  }

}

/** Tells where on the site some content is. */

export function describePage( event: H3Event, { main, collection }: LoadedCollection, document: Document ): ContentPage {

  const { id, original } = document.$alchemy!

  return {
    id,
    collection: collection.name,
    name:       collection.group ?? collection.name,
    ...isMarkdown( collection ) && { path: getPagePaths( String( document.path ), collection )[0]!, title: String( document.title ?? getOriginal( document, 'title' ) ?? '' ) },
    ...collection.locale && { locale: collection.locale },
    ...getSettings( event ).settings.includes( collection.name ) && { isShared: true },
    ...isHidden( original ?? document, main ) && { isHidden: true }
  }

}

/** Finds the text of a page. A page can do without one, and data never has it. */

export async function findPageText( event: H3Event, { collection }: LoadedCollection, document: Document ) {

  if ( !isMarkdown( collection ))
    return undefined

  return findCurrentText( event, { id: document.$alchemy!.id, field: TEXT_FIELD, collection: collection.name }).catch(() => undefined )

}

export function isMarkdown({ sources }: EditableCollection ) {

  return sources.some(( source: EditableSource ) => source.asset )

}
