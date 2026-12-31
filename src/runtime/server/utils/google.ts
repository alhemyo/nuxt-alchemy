import { getChallenge } from './login-attempt'

import type { LoginApp, LoginAttempt, LoginProfile } from './login-attempt'

const TOKEN_URL     = 'https://oauth2.googleapis.com/token'
const AUTHORIZE_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const ISSUERS       = [ 'https://accounts.google.com', 'accounts.google.com' ]

/** Finds the page at Google where someone chooses their account. */

export function getGoogleUrl( app: LoginApp, attempt: LoginAttempt ) {

  const query = new URLSearchParams({
    state:                 attempt.state,
    nonce:                 attempt.nonce,
    scope:                 'openid email profile',
    prompt:                'select_account',
    client_id:             app.clientId,
    redirect_uri:          app.redirectUri,
    response_type:         'code',
    code_challenge:        getChallenge( attempt ),
    code_challenge_method: 'S256'
  })

  return `${AUTHORIZE_URL}?${query}`

}

/**
 * Exchanges Google's code for the person's profile.
 *
 * @returns undefined when Google refuses the code or the answer is not meant for this login
 */

export async function getGoogleProfile( app: LoginApp, code: string, attempt: LoginAttempt ) {

  const response = await fetch( TOKEN_URL, {
    method: 'POST',
    signal: AbortSignal.timeout( 10_000 ),
    body:   new URLSearchParams({
      code,
      client_id:     app.clientId,
      grant_type:    'authorization_code',
      redirect_uri:  app.redirectUri,
      client_secret: app.clientSecret,
      code_verifier: attempt.verifier
    })
  })

  if ( !response.ok )
    return undefined

  const { id_token: idToken } = await response.json() as { id_token?: string }

  return readIdToken( idToken, app.clientId, attempt.nonce )

}

/**
 * Reads the profile from an ID token and checks that it is meant for this login.
 *
 * The signature isn't checked, which Google allows for a token its own server just sent over HTTPS.
 * Never pass in a token that came from a browser.
 */

export function readIdToken( token: string | undefined, clientId: string, nonce: string ): LoginProfile | undefined {

  const claims = decodeClaims( token )

  const isForThisLogin = claims?.aud === clientId && claims.nonce === nonce && ISSUERS.includes( String( claims.iss ))
  const isCurrent      = Number( claims?.exp ) * 1000 > Date.now()
  const isVerified     = String( claims?.email_verified ) === 'true'

  if ( !claims || !isForThisLogin || !isCurrent || !isVerified || !claims.sub || !claims.email )
    return undefined

  return {
    id:      String( claims.sub ),
    name:    String( claims.name || claims.email ),
    emails:  [ String( claims.email ).toLowerCase() ],
    picture: readPicture( claims.picture )
  }

}

/** The browser loads the picture from there, so it has to be Google's own address. */

function readPicture( address: unknown ) {

  if ( typeof address !== 'string' || !URL.canParse( address ))
    return undefined

  const { href, protocol, hostname } = new URL( address )

  return protocol === 'https:' && hostname.endsWith( '.googleusercontent.com' ) ? href : undefined

}

function decodeClaims( token: string | undefined ) {

  try {

    return JSON.parse( Buffer.from( token?.split( '.' )[1] ?? '', 'base64url' ).toString()) as Record<string, unknown>

  }
  catch {

    return undefined

  }

}
