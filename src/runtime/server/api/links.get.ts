import { getEditor } from '../utils/session'
import { findSitePages } from '../utils/site-pages'
import { getQuery, createError, defineEventHandler } from 'h3'

/** Lists the pages an editor can link to. */

export default defineEventHandler( event => {

  if ( !getEditor( event ) && !import.meta.dev )
    throw createError({ statusCode: 401, message: 'You are signed out. Sign in again to continue.' })

  const { locale } = getQuery( event )

  return findSitePages( event, typeof locale === 'string' ? locale : undefined )

})
