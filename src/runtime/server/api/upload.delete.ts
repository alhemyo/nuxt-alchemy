import { assertStrings } from '../utils/changes'
import { getStoredName } from '../../shared/files'
import { assertOwnComputer } from '../utils/settings'
import { getEditor, requireEditor } from '../utils/session'
import { deletePublishedUpload } from '../utils/image-changes'
import { getUploadPath } from '../utils/uploads'
import { findStoredImage, deleteStoredImage } from '../utils/images'
import { readBody, createError, defineEventHandler } from 'h3'

/**
 * Deletes an uploaded image or file that nothing uses. A published one becomes a draft, so its file goes with the next
 * publication. Any other goes right away, like the files of a developer who isn't signed in.
 */

export default defineEventHandler( async event => {

  const isFile = Boolean( import.meta.dev ) && !getEditor( event )
  const editor = isFile ? undefined : requireEditor( event )

  if ( isFile )
    assertOwnComputer( event )

  const body: unknown = await readBody( event )

  assertStrings( body, [ 'path' ])

  const name = getStoredName( body.path )

  // What developers added may be used in the code of a page

  if ( !name || body.path !== getUploadPath( name ))
    throw createError({ statusCode: 404, message: 'This can\'t be deleted here.' })

  if ( editor ) {

    if ( findStoredImage( name )?.version === '' )
      deleteStoredImage( name )
    else
      await deletePublishedUpload( event, name, editor )

  }
  else if ( import.meta.dev ) {

    const { deleteUploadFile } = await import( '../utils/image-files' )
    await deleteUploadFile( name )

  }

  return { isDeleted: true }

})
