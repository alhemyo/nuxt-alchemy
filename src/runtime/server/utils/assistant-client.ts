import { isIP } from 'node:net'

/** An assistant, as it describes itself at its own address. */

export interface AssistantClient {
  /** The address of that description. It is the only thing that can't be made up. */
  id:           string
  /** Can be made up. */
  name:         string
  redirectUris: string[]
}

const MAX_NAME = 60
const MAX_SIZE = 64 * 1024
const PATIENCE = 5000

/** An assistant asks twice while it connects, and more often when something goes wrong. */

const LIFETIME  = 5 * 60 * 1000
const MAX_KNOWN = 50

const LOCAL_HOSTS = [ 'localhost', '127.0.0.1', '[::1]' ]

const known = new Map<string, { client: AssistantClient, until: number }>()

/**
 * Loads what an assistant says about itself. Only call this for someone who is signed in, or strangers could let the
 * site load addresses for them.
 *
 * @returns undefined when it isn't an address of an assistant
 */

export async function loadClient( id: unknown ) {

  if ( !isClientId( id ))
    return undefined

  const found = known.get( id )

  if ( found && found.until > Date.now())
    return found.client

  const client = readClient( id, await loadDescription( id ).catch(() => undefined ))

  if ( client ) {

    known.delete( id )
    known.set( id, { client, until: Date.now() + LIFETIME })

    if ( known.size > MAX_KNOWN )
      known.delete( known.keys().next().value! )

  }

  return client

}

/**
 * Accepts addresses on the internet only, never one of the network that the server is in. A name that only looks like
 * one of the internet doesn't help either, as nothing inside has a certificate for it.
 */

export function isClientId( id: unknown ): id is string {

  if ( typeof id !== 'string' || id.length > 500 || !URL.canParse( id ))
    return false

  const { href, hash, port, protocol, pathname, hostname, username, password } = new URL( id )

  // Written another way, two addresses could mean the same assistant

  if ( href !== id || hash || port || username || password || pathname === '/' )
    return false

  return protocol === 'https:' && hostname.includes( '.' ) && !hostname.endsWith( '.' ) && !hostname.startsWith( '[' ) && !isIP( hostname )

}

async function loadDescription( id: string ) {

  const response = await fetch( id, { signal: AbortSignal.timeout( PATIENCE ), headers: { accept: 'application/json' }, redirect: 'error' })

  if ( !response.ok || !response.body )
    return undefined

  const parts = [] as Uint8Array[]

  let size = 0

  for await ( const part of response.body as unknown as AsyncIterable<Uint8Array> ) {

    size += part.length

    if ( size > MAX_SIZE )
      return undefined

    parts.push( part )

  }

  return JSON.parse( Buffer.concat( parts ).toString()) as unknown

}

/** Keeps what is needed from a description, when it is really about this address. */

export function readClient( id: string, description: unknown ): AssistantClient | undefined {

  const { client_id, client_name, redirect_uris } = ( description ?? {}) as Record<string, unknown>

  if ( client_id !== id || !Array.isArray( redirect_uris ))
    return undefined

  const redirectUris = redirect_uris.filter( isRedirectUri )
  const name         = typeof client_name === 'string' ? client_name.replace( /[\p{C}\s]+/gu, ' ' ).trim().slice( 0, MAX_NAME ) : ''

  return redirectUris.length ? { id, redirectUris, name: name || new URL( id ).hostname } : undefined

}

/** Someone who allowed an assistant is only sent to a safe address, or to a program on their own computer. */

function isRedirectUri( address: unknown ): address is string {

  if ( typeof address !== 'string' || !URL.canParse( address ))
    return false

  const { hash, protocol } = new URL( address )

  return !hash && ( protocol === 'https:' || isOnComputer( address ))

}

export function isOnComputer( address: string ) {

  const { protocol, hostname } = new URL( address )

  return protocol === 'http:' && LOCAL_HOSTS.includes( hostname )

}

/** Tells whether an assistant named an address before. A program on a computer gets another port each time. */

export function hasRedirectUri({ redirectUris }: AssistantClient, address: unknown ): address is string {

  if ( typeof address !== 'string' || !isRedirectUri( address ))
    return false

  return redirectUris.includes( address ) || ( isOnComputer( address ) && redirectUris.some( item => isOnComputer( item ) && removePort( item ) === removePort( address )))

}

function removePort( address: string ) {

  const url = new URL( address )

  url.port = ''

  return url.href

}
