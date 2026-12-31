/// <reference path="../../virtual.d.ts" />

import { isText } from '../../shared/definitions'
import { isHidden } from './visibility'
import { collections } from '#alchemy/collections'
import { getPath, getPagePaths } from './collections'
import { findOldPaths } from './moved-pages'
import { getKey } from './new-tasks'
import { getEditor } from './session'
import { findDocumentTasks } from './tasks'
import { getFieldDefinitions } from './definitions'
import { getPagePath, getNewPageId } from './page-ids'
import { getOriginal, isUntranslated } from '../../shared/translation'
import { loadSite, isMarkdown, describePage, findPageText } from './site-content'

import type { H3Event } from 'h3'
import type { TodoPage } from '../../types'
import type { LinkCheck } from './tasks'
import type { Document, LoadedCollection } from './site-content'

/**
 * Finds everything on the site that still needs an editor, by page and language. What visitors can't see
 * anyway, because the page is hidden, isn't listed.
 *
 * @param known Texts to leave out that nobody translated yet, by document
 */

export async function findTodo( event: H3Event, known?: Map<string, string[]> ): Promise<TodoPage[]> {

  const [ loaded, moved ] = await Promise.all([ loadSite( event ), findOldPaths( event, Boolean( getEditor( event ))) ])

  const checkLink = createLinkCheck( loaded, new Map([ ...moved ].map(([ path, page ]) => [ path, getPath( page ) ])))

  const pages = await Promise.all( loaded.flatMap( source => source.documents
    .filter( document => !isHidden(( document.$alchemy!.original ?? document ), source.main ))
    .map( document => describe( event, source, document, checkLink, known ))
  ))

  return pages.filter( page => page.tasks.length )

}

async function describe( event: H3Event, source: LoadedCollection, document: Document, checkLink: LinkCheck, known?: Map<string, string[]> ): Promise<TodoPage> {

  const { original, generated = [] } = document.$alchemy!

  const page        = describePage( event, source, document )
  const text        = await findPageText( event, source, document )
  const definitions = getFieldDefinitions( source.collection.schema )
  const skipped     = known?.get( getKey( page )) ?? []

  const tasks = findDocumentTasks( document, {
    skipped,
    checkLink,
    definitions,
    text:     text?.isOwn ? text.text : undefined,
    original: text?.isOwn ? undefined : text?.text
  })

  // Not one of its words is translated

  const texts       = definitions.filter( item => isText( item ) && getOriginal( document, item.field ) && !generated.includes( item.field ))
  const isUntouched = !skipped.length && isMarkdown( source.collection ) && Boolean( original ) && !( text?.isOwn && text.text.trim()) && texts.every( item => isUntranslated( document, item.field ))

  return { ...page, tasks, ...isUntouched && { isUntouched: true } }

}

// ---- [ LINKS ]

/**
 * Prepares a check for links to pages that visitors can't open. A deleted page leaves nothing behind, so it is
 * recognised by its address: in a folder where editors add and delete pages.
 *
 * @param moved The new address of pages that had another one, which still works
 */

function createLinkCheck( loaded: LoadedCollection[], moved: Map<string, string> ): LinkCheck {

  const sources = loaded.filter(({ collection }) => isMarkdown( collection ))
  const locales = new Set( collections.map( item => item.locale ).filter( Boolean ))
  const pages   = new Map<string, boolean>()

  for ( const { main, documents, collection } of sources ) {
    for ( const document of documents )
      pages.set( getPagePaths( String( document.path ), collection )[0]!, isHidden( document.$alchemy?.original ?? document, main ))
  }

  const folders = sources
    .filter(({ main, collection }) => main === collection && main.hasPages )
    .map(({ main }) => getPagePaths( getPagePath( getNewPageId( main, 'new' )! ), main )[0]!.replace( /new$/, '' ))

  return address => {

    if ( !address.startsWith( '/' ))
      return undefined

    const linked = cleanPath( address, locales )
    const path   = pages.has( linked ) ? linked : moved.get( linked ) ?? linked

    if ( pages.has( path ))
      return pages.get( path ) ? 'hidden' : undefined

    return folders.some( folder => path.startsWith( folder ) && /^[^/]+$/.test( path.slice( folder.length ))) ? 'deleted' : undefined

  }

}

/** Leaves out what doesn't name the page: its language, and what comes after `?` and `#`. */

function cleanPath( address: string, locales: Set<string | undefined> ) {

  const [ path = '' ]          = address.split( /[?#]/ )
  const [ first, ...others ] = decode( path ).split( '/' ).filter( Boolean )

  return `/${( locales.has( first ) ? others : [ first, ...others ]).filter( Boolean ).join( '/' )}`

}

function decode( path: string ) {

  try {

    return decodeURI( path )

  }
  catch {

    return path

  }

}
