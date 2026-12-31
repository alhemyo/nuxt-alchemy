import { useRuntimeConfig } from '#imports'
import { getHeader, createError } from 'h3'

import type { H3Event } from 'h3'
import type { GitHubApp } from './github'

const LOCAL_HOSTS = [ 'localhost', '127.0.0.1', '[::1]' ]

/** Server-only settings. Each can be set with a `NUXT_ALCHEMY_*` environment variable. */

export interface AlchemySettings {
  /** The commit this build is made from. Empty when it isn't known. */
  commit?:   string
  /** Some of those before it. */
  commits?:  string[]
  /** What the site is called, for the sign-in page. */
  name?:     string
  github?:   GitHubApp
  google:    { clientId: string, clientSecret: string }
  editors:   string | string[]
  /** Where drafts are kept until they are published. */
  drafts?:   'github' | 'database'
  /** Protects drafts on GitHub. Without it, the key of the GitHub App does. */
  secret?:   string
  siteUrl:   string
  database:  string
  settings:  string[]
  /** Development only: the secret that marks requests from this computer. */
  computer?: string
  loginPath: string
  /** Whether editors may connect their assistants. */
  assistants?: boolean
}

export function getSettings( event?: H3Event ) {

  return useRuntimeConfig( event ).alchemy as unknown as AlchemySettings

}

/**
 * The site's own origin, such as `https://example.com`.
 *
 * In production it comes from the settings only, because a visitor controls the Host header.
 *
 * @returns undefined when the address is missing or not secure enough for a login
 */

export function getSiteOrigin( event: H3Event ) {

  const { siteUrl } = getSettings( event )

  if ( !import.meta.dev )
    return getSecureOrigin( siteUrl )

  // Development servers change ports, so a local address is taken as it is

  const origin = getSecureOrigin( `http://${getHeader( event, 'host' )}` )

  return origin ?? getSecureOrigin( siteUrl )

}

/** Accepts HTTPS, and plain HTTP on this computer only. */

function getSecureOrigin( address: string ) {

  if ( !URL.canParse( address ))
    return undefined

  const url = new URL( address )

  return url.protocol === 'https:' || LOCAL_HOSTS.includes( url.hostname ) ? url.origin : undefined

}

/** Refuses requests sent from other websites. Every endpoint that changes something calls this. */

export function assertOwnOrigin( event: H3Event ) {

  const origin = getHeader( event, 'origin' )

  if ( !origin || origin !== getSiteOrigin( event ))
    throw createError({ statusCode: 403, message: 'This request came from another website.' })

}

/**
 * Refuses what doesn't come from this computer. In development, nobody has to sign in to change files, and a
 * server started with `--host` also answers others on the same network.
 */

export function assertOwnComputer( event: H3Event ) {

  assertOwnOrigin( event )

  const { computer } = getSettings( event )

  // Set by `own-computer.ts`, which sees who really asks

  if ( !computer || getHeader( event, 'x-alchemy-computer' ) !== computer )
    throw createError({ statusCode: 403, message: 'Without signing in, changes are only possible on the computer that runs the site.' })

}

/** People allowed to edit, by email address. */

export function isInvited( email: string, event?: H3Event ) {

  const { editors } = getSettings( event )
  const emails      = Array.isArray( editors ) ? editors : editors.split( ',' )

  return emails.some( item => item.trim().toLowerCase() === email.toLowerCase())

}

/** Keeps a return address on this site, so a login link can't send someone elsewhere. */

export function getSafePath( path: unknown, origin: string ) {

  if ( typeof path !== 'string' || !path.startsWith( '/' ) || !URL.canParse( path, origin ))
    return '/'

  const url = new URL( path, origin )

  // `/x/..//example.com` becomes `//example.com`, which a browser takes for another website

  const pathname = url.pathname.replace( /^\/+/, '/' )

  return url.origin === origin ? pathname + url.search + url.hash : '/'

}
