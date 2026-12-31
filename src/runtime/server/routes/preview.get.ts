import { getEditor } from '../utils/session'
import { startPreview } from '../utils/previews'
import { getSafePath, getSiteOrigin } from '../utils/settings'
import { escapeText, getSiteName, renderPlainPage } from '../utils/plain-page'

import {
  getQuery,
  sendRedirect,
  setResponseHeaders,
  setResponseStatus,
  defineEventHandler
} from 'h3'

/** Opens a preview link: remembers its key, and goes on to the page without it in the address. */

export default defineEventHandler( event => {

  const { to, key } = getQuery( event )
  const path        = getSafePath( to, getSiteOrigin( event ) ?? 'http://localhost' )

  // An editor sees the drafts anyway, and goes on editing

  if ( getEditor( event ) || ( typeof key === 'string' && startPreview( event, key ))) {

    setResponseHeaders( event, { 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' })

    return sendRedirect( event, path )

  }

  setResponseStatus( event, 410 )

  return renderPlainPage( event, getSiteName( event ), `<h1>This preview has ended</h1>
      <p>Ask the person who sent you the link for a new one.</p>
      <a class="back" href="${escapeText( path )}">Go to the site</a>` )

})
