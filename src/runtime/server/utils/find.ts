import { findWords } from './words'
import { getFieldDefinitions } from './definitions'
import { loadSite, describePage, findPageText } from './site-content'

import type { H3Event } from 'h3'
import type { FoundPage } from '../../types'

/** Finds some words everywhere on the site, by page and language, with the drafts of all editors. */

export async function findOnSite( event: H3Event, words: string ): Promise<FoundPage[]> {

  const loaded = await loadSite( event )

  const pages = await Promise.all( loaded.flatMap( source => source.documents.map( async document => {

    const text = await findPageText( event, source, document )

    return {
      ...describePage( event, source, document ),
      places: findWords( document, words, {
        text:        text?.isOwn ? text.text : undefined,
        definitions: getFieldDefinitions( source.collection.schema )
      })
    }

  })))

  return pages.filter( page => page.places.length )

}
