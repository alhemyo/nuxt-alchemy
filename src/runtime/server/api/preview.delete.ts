import { endPreview } from '../utils/previews'
import { assertOwnOrigin } from '../utils/settings'
import { defineEventHandler } from 'h3'

/** Goes back to the site as everyone sees it. The link itself keeps working. */

export default defineEventHandler( event => {

  assertOwnOrigin( event )
  endPreview( event )

  return { isPreview: false }

})
