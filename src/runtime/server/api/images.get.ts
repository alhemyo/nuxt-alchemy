import { getEditor } from '../utils/session'
import { getGallery } from '../utils/images'
import { describeUploads } from '../utils/image-uses'
import { createError, defineEventHandler } from 'h3'

/** Lists the images an editor can choose from, and where each one is used. */

export default defineEventHandler( async event => {

  const editor = getEditor( event )

  if ( !editor && !import.meta.dev )
    throw createError({ statusCode: 401, message: 'You are signed out. Sign in again to continue.' })

  // Drafts are not shown to a developer who isn't signed in, so they aren't offered either

  return await describeUploads( event, getGallery( Boolean( editor )))

})
