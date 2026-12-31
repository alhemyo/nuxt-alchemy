import { endPreview } from '../utils/previews'
import { endSession } from '../utils/session'
import { assertOwnOrigin } from '../utils/settings'
import { defineEventHandler } from 'h3'

export default defineEventHandler( event => {

  assertOwnOrigin( event )
  endSession( event )

  // Nothing private must stay behind, also from a link that was opened before signing in

  endPreview( event )

  return { isSignedOut: true }

})
