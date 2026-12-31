import { findPage } from '../utils/page-info'
import { getEditor } from '../utils/session'
import { getQuery, createError, defineEventHandler } from 'h3'

/** Tells the editor which page an address belongs to, if editors can add and delete pages like it. */

export default defineEventHandler( async event => {

  if ( !getEditor( event ) && !import.meta.dev )
    throw createError({ statusCode: 401, message: 'You are signed out. Sign in again to continue.' })

  const { path } = getQuery( event )

  return { page: typeof path === 'string' ? await findPage( event, path ) : null }

})
