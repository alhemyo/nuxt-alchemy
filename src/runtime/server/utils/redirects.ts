import { getSlug } from './page-ids'
import { seesDrafts } from './readers'
import { findOldPaths } from './moved-pages'
import { getPath, getPagePaths, getEditableCollection } from './collections'
import { findDocument, getEditableDocument } from './document'

import type { H3Event } from 'h3'
import type { EditableName } from '../../types'

/**
 * Finds where a page is that had another address before.
 *
 * @param path The address someone asks for, with or without its language
 * @returns the same address with its new last part, or undefined when there is nothing to go to
 */

export async function findNewAddress( event: H3Event, path: string ) {

  const withDrafts = seesDrafts( event )
  const moved      = await findOldPaths( event, withDrafts )

  if ( !moved.size )
    return undefined

  const address = decode( path.replace( /(?!^)\/$/, '' ))

  for ( const [ oldPath, page ] of moved ) {

    const collection = getEditableCollection( page.collection )

    // `/mk/news/oven` is the same page as `/news/oven`

    if ( oldPath !== address && getPagePaths( address, collection )[0] !== oldPath )
      continue

    // A page that is there now comes first, and a hidden one stays a secret

    const isTaken = await findDocument( event, collection, withDrafts, oldPath )
    const isShown = !isTaken && await getEditableDocument( event, ( collection.group ?? collection.name ) as EditableName, { path: getPath( page ) })

    return isShown ? path.replace( /[^/]+(\/?)$/, ( _, end: string ) => encodeURIComponent( getSlug( page.id )) + end ) : undefined

  }

  return undefined

}

function decode( path: string ) {

  try {

    return decodeURI( path )

  }
  catch {

    return path

  }

}
