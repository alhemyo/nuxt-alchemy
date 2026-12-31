import { getEditor } from '../utils/session'
import { findPageDocuments } from '../utils/page-details'
import { getQuery, createError, defineEventHandler } from 'h3'

/** More than any page shows, and few enough to load at once. */

const MAX_DOCUMENTS = 50

/** Loads the content behind a page, for the panel with its details. */

export default defineEventHandler( event => {

  if ( !getEditor( event ) && !import.meta.dev )
    throw createError({ statusCode: 401, message: 'You are signed out. Sign in again to continue.' })

  const { path, shown, locale } = getQuery( event )

  if ( typeof path !== 'string' )
    throw createError({ statusCode: 400, message: 'The address of the page is missing.' })

  // Each one as its collection and id: `home:home/home.yml`

  const references = [ shown ?? [] ].flat().slice( 0, MAX_DOCUMENTS ).map( String ).map( name => {
    const [ collection, ...id ] = name.split( ':' )
    return { id: id.join( ':' ), collection: collection! }
  })

  return findPageDocuments( event, path, typeof locale === 'string' ? locale : undefined, references )

})
