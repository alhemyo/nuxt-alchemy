import { createHash, randomBytes } from 'node:crypto'

/** Who can confirm that someone is who they say. */

export type LoginProvider = 'github' | 'google'

/** Secrets that tie the provider's answer to the browser that started the login. */

export interface LoginAttempt {
  to:       string
  state:    string
  nonce:    string
  provider: LoginProvider
  verifier: string
}

/** The site, as the provider knows it. */

export interface LoginApp {
  origin:       string
  clientId:     string
  redirectUri:  string
  clientSecret: string
}

export interface LoginProfile {
  /** Never changes, while a name and an address can. */
  id:       string
  name:     string
  /** Only those that the provider has verified. */
  emails:   string[]
  picture?: string
}

export function createLoginAttempt( provider: LoginProvider, to: string ): LoginAttempt {

  return { to, provider, state: createSecret(), nonce: createSecret(), verifier: createSecret() }

}

/**
 * Reads the attempt that the browser kept.
 *
 * @returns undefined unless it was started with this provider
 */

export function readLoginAttempt( provider: LoginProvider, cookie: string | undefined ) {

  try {

    const attempt = JSON.parse( cookie ?? '' ) as LoginAttempt

    return attempt.provider === provider && attempt.state && attempt.nonce && attempt.verifier ? attempt : undefined

  }
  catch {

    return undefined

  }

}

/** The provider gets this first, and the secret behind it only together with the code. */

export function getChallenge({ verifier }: LoginAttempt ) {

  return createHash( 'sha256' ).update( verifier ).digest( 'base64url' )

}

function createSecret() {

  return randomBytes( 32 ).toString( 'base64url' )

}
