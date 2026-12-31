import { getEditor } from '../utils/session'
import { getDownloads } from '../utils/downloads'
import { describeUploads } from '../utils/image-uses'
import { createError, defineEventHandler } from 'h3'

/** Lists the files that visitors can download, and where each one is used. */

export default defineEventHandler( async event => {

  const editor = getEditor( event )

  if ( !editor && !import.meta.dev )
    throw createError({ statusCode: 401, message: 'You are signed out. Sign in again to continue.' })

  return await describeUploads( event, getDownloads( Boolean( editor )))

})
