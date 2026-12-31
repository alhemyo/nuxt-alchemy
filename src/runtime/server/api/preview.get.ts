import { endPreview, hasPreview } from '../utils/previews'
import { setResponseHeader, defineEventHandler } from 'h3'

/** Tells the browser whether its preview still works. */

export default defineEventHandler( event => {

  const isPreview = hasPreview( event )

  setResponseHeader( event, 'cache-control', 'private, no-store' )

  // A link that ended leaves cookies behind, which would keep loading the note for nothing

  if ( !isPreview )
    endPreview( event )

  return { isPreview }

})
