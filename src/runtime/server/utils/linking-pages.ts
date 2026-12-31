import { findOwnEntries } from './entries'
import { getFieldDefinitions } from './definitions'
import { loadSite, describePage, findPageText } from './site-content'
import { writeTextLinks, writeValueLinks, createLinkWriter } from './page-links'

import type { H3Event } from 'h3'
import type { ContentPage } from '../../types'
import type { AddressChange } from './page-links'

/** Finds everything on the site with a link that would change, in every language, as editors see it. */

export async function findLinkingPages( event: H3Event, changes: AddressChange[] ): Promise<ContentPage[]> {

  if ( !changes.length )
    return []

  const write  = createLinkWriter( changes )
  const loaded = await loadSite( event )

  const found = await Promise.all( loaded.flatMap( source => {

    const definitions = getFieldDefinitions( source.collection.schema )

    return source.documents.map( async document => {

      const text   = await findPageText( event, source, document )
      const isText = Boolean( text?.isOwn ) && writeTextLinks( text!.text, write ) !== text!.text

      const isLinking = isText || findOwnEntries( document, definitions ).some(({ value, definition }) => writeValueLinks( value, definition, write ) !== value )

      return isLinking ? [ describePage( event, source, document ) ] : []

    })

  }))

  return found.flat()

}
