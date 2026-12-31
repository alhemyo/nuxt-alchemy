/// <reference path="../../virtual.d.ts" />

import { collections } from '#alchemy/collections'
import { isHidden } from './visibility'
import { getPagePaths } from './collections'
import { getEditableDocuments } from './documents'

import type { H3Event } from 'h3'
import type { SitePage, Translation, EditableName, EditableSource } from '../../types'

interface ListedPage {
  path:      string
  title?:    string
  $alchemy?: Translation
}

/** Lists every page that comes from content, with its title in one language. */

export async function findSitePages( event: H3Event, locale?: string ): Promise<SitePage[]> {

  const pages = collections.filter( item => !item.main && item.sources.some(( source: EditableSource ) => source.asset ))

  const lists = await Promise.all( pages.map( async collection => {

    const documents = await getEditableDocuments( event, ( collection.group ?? collection.name ) as EditableName, { locale }) as unknown as ListedPage[]

    return documents.map( document => ({
      path:  getPagePaths( document.path, collection )[0]!,
      title: document.title || document.path,
      ...isHidden( document.$alchemy?.original ?? document, collection ) && { isHidden: true }
    }))

  }))

  return lists.flat()

}
