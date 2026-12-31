import { useRuntimeConfig } from '#imports'
import { findNewAddress } from '../utils/redirects'
import { sendRedirect, setResponseHeader, defineEventHandler } from 'h3'

/** Not pages: files, and what the server answers itself. */

const OTHER = /^\/(?:api|_\w+)(?:\/|$)|\.\w+$/

/** Sends visitors who come to an old address of a page to its new one, such as from a search engine. */

export default defineEventHandler( async event => {

  const [ path = '', query ] = event.path.split( /\?(.*)/s )

  if ( ![ 'GET', 'HEAD' ].includes( event.method ) || OTHER.test( path ))
    return

  // A problem here must not take the rest of the site down

  const address = await findNewAddress( event, path ).catch(() => undefined )

  if ( !address )
    return

  // An editor can bring the old address back, so browsers have to ask again

  setResponseHeader( event, 'cache-control', 'no-cache' )

  return sendRedirect( event, `${useRuntimeConfig( event ).app.baseURL.replace( /\/$/, '' )}${address}${query ? `?${query}` : ''}`, 301 )

})
