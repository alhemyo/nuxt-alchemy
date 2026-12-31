import { getChallenge } from './login-attempt'

import type { LoginApp, LoginAttempt, LoginProfile } from './login-attempt'

const WEB = 'https://github.com/login/oauth'

interface GitHubUser {
  id:         number
  name:       string | null
  login:      string
  avatar_url: string
}

interface GitHubEmail {
  email:    string
  primary:  boolean
  verified: boolean
}

/** Finds the page at GitHub where someone chooses their account. */

export function getGitHubUrl( app: LoginApp, attempt: LoginAttempt ) {

  const query = new URLSearchParams({
    state:                 attempt.state,
    prompt:                'select_account',
    client_id:             app.clientId,
    redirect_uri:          app.redirectUri,
    code_challenge:        getChallenge( attempt ),
    code_challenge_method: 'S256'
  })

  return `${WEB}/authorize?${query}`

}

/**
 * Exchanges GitHub's code for the person's profile.
 *
 * @param apiUrl Where GitHub's API is
 * @returns undefined when GitHub refuses the code, or the app may not see their addresses
 */

export async function getGitHubProfile( app: LoginApp, code: string, attempt: LoginAttempt, apiUrl: string ): Promise<LoginProfile | undefined> {

  const response = await fetch( `${WEB}/access_token`, {
    method:   'POST',
    signal:   AbortSignal.timeout( 10_000 ),
    headers:  { accept: 'application/json' },
    redirect: 'error',
    body:     new URLSearchParams({
      code,
      client_id:     app.clientId,
      redirect_uri:  app.redirectUri,
      client_secret: app.clientSecret,
      code_verifier: attempt.verifier
    })
  })

  // A refused code can come with status 200

  const { access_token: token } = await response.json() as { access_token?: string }

  if ( !token )
    return undefined

  try {

    return await readProfile( apiUrl, token )

  }
  finally {

    // It could act for this person, and nobody needs it any more

    await revoke( app, token, apiUrl ).catch(() => undefined )

  }

}

async function readProfile( apiUrl: string, token: string ): Promise<LoginProfile | undefined> {

  const headers = getHeaders( `Bearer ${token}` )
  const paths   = [ 'user', 'user/emails?per_page=100' ]

  const [ user, emails ] = await Promise.all( paths.map( path => fetch( `${apiUrl}/${path}`, { headers, redirect: 'error', signal: AbortSignal.timeout( 10_000 ) }))) as [ Response, Response ]

  if ( !user.ok || !emails.ok )
    return undefined

  const { id, name, login, avatar_url: picture } = await user.json() as GitHubUser

  // Anyone can add an address that isn't theirs, but only its owner can verify it

  const verified = ( await emails.json() as GitHubEmail[] )
    .filter( item => item.verified === true )
    .sort(( a, b ) => Number( b.primary ) - Number( a.primary ))
    .map( item => item.email.toLowerCase())

  if ( !id || !verified.length )
    return undefined

  return { id: String( id ), name: name || login, emails: verified, picture: readPicture( picture ) }

}

async function revoke({ clientId, clientSecret }: LoginApp, token: string, apiUrl: string ) {

  await fetch( `${apiUrl}/applications/${encodeURIComponent( clientId )}/token`, {
    body:     JSON.stringify({ access_token: token }),
    method:   'DELETE',
    signal:   AbortSignal.timeout( 5000 ),
    headers:  getHeaders( `Basic ${Buffer.from( `${clientId}:${clientSecret}` ).toString( 'base64' )}` ),
    redirect: 'error'
  })

}

function getHeaders( authorization: string ) {

  return { authorization, 'accept': 'application/vnd.github+json', 'user-agent': 'nuxt-alchemy', 'x-github-api-version': '2026-03-10' }

}

/** The browser loads the picture from there, so it has to be GitHub's own address. */

function readPicture( address: unknown ) {

  if ( typeof address !== 'string' || !URL.canParse( address ))
    return undefined

  const { href, protocol, hostname } = new URL( address )

  return protocol === 'https:' && hostname === 'avatars.githubusercontent.com' ? href : undefined

}
