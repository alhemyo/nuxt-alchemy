import { assertStrings } from '../utils/changes'
import { assertOwnComputer } from '../utils/settings'
import { getPagePaths, getEditableCollection } from '../utils/collections'
import { getEditor, requireEditor } from '../utils/session'
import { readBody, defineEventHandler } from 'h3'
import { getPagePath } from '../utils/page-ids'

import {
  writeCopy,
  getMainPage,
  writeNewPage,
  addPageDraft,
  getPageCollection
} from '../utils/page-changes'

import type { H3Event } from 'h3'

/** Adds a page, or a copy of one: as a draft for editors, or as a file for a developer who isn't signed in. */

export default defineEventHandler( async event => {

  const isFile = Boolean( import.meta.dev ) && !getEditor( event )

  if ( isFile )
    assertOwnComputer( event )

  const editor = isFile ? undefined : requireEditor( event )

  const { source, reference } = await readPage( event, Boolean( editor ))

  if ( editor ) {

    addPageDraft( reference, source, editor )

  }
  else if ( import.meta.dev ) {

    const { createPageFile } = await import( '../utils/content-files' )
    await createPageFile( reference, source )

  }

  const collection = getEditableCollection( reference.collection )

  return {
    ...reference,
    path:   getPagePaths( getPagePath( reference.id ), collection )[0]!,
    locale: collection.locale,
    target: isFile ? 'file' : 'draft'
  }

})

/** Reads what the browser sent, and turns it into the file of the new page. */

async function readPage( event: H3Event, withDrafts: boolean ) {

  const body: unknown = await readBody( event )

  assertStrings( body, [ 'slug', 'collection' ])

  const { copy, title, values, ...rest } = body as { copy?: unknown, title?: unknown, values?: unknown, isHidden?: unknown }

  const isHidden = rest.isHidden === true

  if ( typeof copy === 'string' ) {

    const original       = getMainPage({ id: copy, collection: body.collection })
    const { id, source } = await writeCopy( event, original, body.slug, { isHidden, withDrafts, title: String( title ?? '' ) })

    return { source, reference: { id, collection: original.collection } }

  }

  const collection     = getPageCollection( body.collection )
  const { id, source } = await writeNewPage( event, collection, body.slug, values, isHidden )

  return { source, reference: { id, collection: collection.name } }

}
