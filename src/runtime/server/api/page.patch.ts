import { findById } from '../utils/document'
import { assertStrings } from '../utils/changes'
import { getPageState } from '../utils/page-state'
import { findLinkingPages } from '../utils/linking-pages'
import { assertOwnComputer } from '../utils/settings'
import { getSlug, getMovedId } from '../utils/page-ids'
import { getPath, getEditableCollection } from '../utils/collections'
import { getEditor, requireEditor } from '../utils/session'
import { readBody, createError, defineEventHandler } from 'h3'
import { getMainPage, checkAddress, changeAddress, moveDraftPage } from '../utils/page-changes'

/**
 * Changes the address of a page. One that is published keeps it until the change is published too, unless a
 * developer who isn't signed in changes the files.
 */

export default defineEventHandler( async event => {

  const isFile = Boolean( import.meta.dev ) && !getEditor( event )

  if ( isFile )
    assertOwnComputer( event )

  const editor        = isFile ? undefined : requireEditor( event )
  const body: unknown = await readBody( event )

  assertStrings( body, [ 'id', 'slug', 'collection' ])

  const page       = getMainPage( body )
  const collection = getEditableCollection( page.collection )
  const { slug }   = body

  if ( !await findById( event, collection, page.id, Boolean( editor )))
    throw createError({ statusCode: 404, message: 'This page no longer exists.' })

  const { isDraft, isDeleted } = getPageState( page, Boolean( editor ))

  if ( isDeleted )
    throw createError({ statusCode: 409, message: 'This page is deleted. Undo that to change it.' })

  // The address that follows the title is only for a page nobody could link to yet

  if (( body as { isNew?: unknown }).isNew === true && !isDraft )
    throw createError({ statusCode: 409, message: 'This page is published by now.' })

  const isSame          = slug === getSlug( page.id )
  const { id, problem } = isSame ? { id: page.id } : await checkAddress( event, collection, slug, page )

  if ( !id )
    throw createError({ statusCode: 422, message: 'Some fields need your attention.', data: { problems: { $slug: problem } } })

  const isMoved = !isSame && ( isDraft || !editor )

  if ( !editor && isMoved && import.meta.dev ) {

    const { movePageFiles } = await import( '../utils/content-files' )
    const change = { to: slug, path: getPath( page ) }
    await movePageFiles( page, change, await findLinkingPages( event, [ change ]))

  }
  else if ( editor && isDraft ) {

    moveDraftPage( page, id )

  }
  else if ( editor ) {

    changeAddress( page, slug, editor )

  }

  const reference = { id: isMoved ? getMovedId( page.id, slug ) : page.id, collection: page.collection }

  return { ...reference, isMoved, path: getPath( reference ), locale: collection.locale, target: isFile ? 'file' : 'draft' }

})
