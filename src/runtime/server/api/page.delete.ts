import { findById } from '../utils/document'
import { assertStrings } from '../utils/changes'
import { assertOwnComputer } from '../utils/settings'
import { getEditableCollection } from '../utils/collections'
import { deletePage, getMainPage } from '../utils/page-changes'
import { getEditor, requireEditor } from '../utils/session'
import { readBody, createError, defineEventHandler } from 'h3'

/** Deletes a page in all languages: as a draft for editors, or its files for a developer who isn't signed in. */

export default defineEventHandler( async event => {

  const isFile = Boolean( import.meta.dev ) && !getEditor( event )

  if ( isFile )
    assertOwnComputer( event )

  const editor        = isFile ? undefined : requireEditor( event )
  const body: unknown = await readBody( event )

  assertStrings( body, [ 'id', 'collection' ])

  const page = getMainPage( body )

  if ( !await findById( event, getEditableCollection( page.collection ), page.id, Boolean( editor )))
    throw createError({ statusCode: 404, message: 'This page no longer exists.' })

  if ( editor ) {

    await deletePage( page, editor )

  }
  else if ( import.meta.dev ) {

    const { deletePageFiles } = await import( '../utils/content-files' )
    await deletePageFiles( page )

  }

  return { target: isFile ? 'file' : 'draft' }

})
