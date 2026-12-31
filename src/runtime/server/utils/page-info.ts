import { getSlug } from './page-ids'
import { findReader } from './readers'
import { collections } from '#alchemy/collections'
import { getPagePaths } from './collections'
import { getPageState } from './page-state'
import { findDocument, prepareDocument } from './document'

import type { H3Event } from 'h3'
import type { PageInfo, DocumentRef, EditableCollection } from '../../types'

/** Finds the page at an address of the site, in any language. It is described in the main one. */

export async function findPage( event: H3Event, path: string ): Promise<PageInfo | null> {

  const reader = findReader( event )

  for ( const collection of collections.filter( item => item.hasPages && !item.main )) {

    const published = await findDocument( event, collection, reader.withDrafts, path )
    const document  = published && await prepareDocument({ reader, published, collection })

    if ( document )
      return describePage({ id: published.id, collection: collection.name }, String(( document as { title?: unknown }).title ?? '' ), String( published.path ), collection, reader.withDrafts )

  }

  return null

}

function describePage({ id }: DocumentRef, title: string, path: string, collection: EditableCollection, withDrafts: boolean ): PageInfo {

  const { isDraft, newSlug, isDeleted } = getPageState({ id, collection: collection.name }, withDrafts )

  return {
    id,
    title,
    slug:       getSlug( id ),
    path:       getPagePaths( path, collection )[0]!,
    locale:     collection.locale,
    newSlug,
    collection: collection.name,
    isNew:      Boolean( isDraft ),
    isDeleted:  Boolean( isDeleted )
  }

}
