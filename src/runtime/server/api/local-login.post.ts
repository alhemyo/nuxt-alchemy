import { LOCAL_EMAIL, startSession } from '../utils/session'
import { getQuery, sendRedirect, defineEventHandler } from 'h3'
import { getSafePath, getSiteOrigin, assertOwnComputer } from '../utils/settings'

/** Signs a developer in without an account, to try drafts. Registered in development only. */

export default defineEventHandler( event => {

  assertOwnComputer( event )
  startSession( event, { name: 'Developer', email: LOCAL_EMAIL })

  // The request was just checked to come from this origin

  const origin = getSiteOrigin( event )!

  return sendRedirect( event, origin + getSafePath( getQuery( event ).to, origin ), 303 )

})
