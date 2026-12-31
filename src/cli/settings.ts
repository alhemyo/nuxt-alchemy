import { readSettings } from './env-file'

import type { AppKey } from './github'

/** What Alchemy needs to know, by the names a host has to use. */

export const names = {
  appId:        'NUXT_ALCHEMY_GITHUB_APP_ID',
  siteUrl:      'NUXT_ALCHEMY_SITE_URL',
  editors:      'NUXT_ALCHEMY_EDITORS',
  githubId:     'NUXT_ALCHEMY_GITHUB_CLIENT_ID',
  googleId:     'NUXT_ALCHEMY_GOOGLE_CLIENT_ID',
  privateKey:   'NUXT_ALCHEMY_GITHUB_PRIVATE_KEY',
  githubSecret: 'NUXT_ALCHEMY_GITHUB_CLIENT_SECRET',
  googleSecret: 'NUXT_ALCHEMY_GOOGLE_CLIENT_SECRET'
}

/** Who can confirm that an editor is who they say. */

export type Provider = 'github' | 'google'

/** The site's id and secret at a provider, which let editors sign in. */

export interface Client {
  clientId:     string
  clientSecret: string
}

/** Reads the settings as the site would: from `.env`, unless the computer itself has them. */

export function readSiteSettings( folder: string, computer: Record<string, string | undefined> = process.env ) {

  const saved = readSettings( folder )

  return Object.fromEntries( Object.entries( names ).map(([ key, name ]) => [ key, ( computer[name] || saved[name] || '' ).trim() ])) as Record<keyof typeof names, string>

}

export function getAppKey({ appId, privateKey }: AppKey ): AppKey | undefined {

  return appId && privateKey ? { appId, privateKey: privateKey.replaceAll( '\\n', '\n' ) } : undefined

}

export function getClient( provider: Provider, settings: Record<keyof typeof names, string> ): Client | undefined {

  const clientId     = settings[`${provider}Id`]
  const clientSecret = settings[`${provider}Secret`]

  return clientId && clientSecret ? { clientId, clientSecret } : undefined

}

/** Where a provider sends editors back to. It has to be entered there exactly like this. */

export function getCallback( provider: Provider, origin: string ) {

  return `${origin}/api/_alchemy/${provider}/callback`

}

export function readEmails( text: string ) {

  return text.split( ',' ).map( item => item.trim()).filter( Boolean )

}

export function isEmail( text: string ) {

  return /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test( text )

}

/**
 * Reads the address of a site the way someone would type it, such as `example.com/`.
 *
 * @returns undefined unless editors could sign in there. That needs HTTPS, except on this computer.
 */

export function readOrigin( text: string ) {

  const address = /^https?:\/\//i.test( text ) ? text : `https://${text}`

  if ( !URL.canParse( address ))
    return undefined

  const { origin, protocol, hostname } = new URL( address )

  if ( isOwnComputer( hostname ))
    return origin

  return protocol === 'https:' && hostname.includes( '.' ) ? origin : undefined

}

export function isOwnComputer( hostname: string ) {

  return [ 'localhost', '127.0.0.1', '[::1]' ].includes( hostname )

}
