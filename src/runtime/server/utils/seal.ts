import { getSettings } from './settings'
import { getGitHubApp } from './github'
import { gzipSync, gunzipSync } from 'node:zlib'
import { hkdfSync, createHmac, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'

/** What something was sealed for. It can't be opened as anything else. */

type Purpose = 'undo' | 'file' | 'state' | 'session' | `unsent ${string}`

const NONCE = 12
const TAG   = 16

let known: { secret: string, key: Buffer } | undefined

/** Makes the key from a secret the server has anyway, so nothing else has to be set up. */

function getKey() {

  const secret = getSettings().secret || getGitHubApp()?.privateKey

  if ( !secret )
    throw new Error( 'There is no secret to protect the drafts with.' )

  if ( known?.secret !== secret )
    known = { secret, key: Buffer.from( hkdfSync( 'sha256', secret, 'nuxt-alchemy', 'drafts', 32 )) }

  return known.key

}

/** Encrypts something, so nobody else can read or change it, wherever it is kept. */

export function sealBytes( data: Uint8Array, purpose: Purpose ) {

  const nonce  = randomBytes( NONCE )
  const cipher = createCipheriv( 'aes-256-gcm', getKey(), nonce ).setAAD( Buffer.from( purpose ))

  return Buffer.concat([ nonce, cipher.update( data ), cipher.final(), cipher.getAuthTag() ])

}

/** @returns undefined when it wasn't sealed here for this, or with another secret */

export function openBytes( sealed: Uint8Array, purpose: Purpose ) {

  const data = Buffer.from( sealed )

  if ( data.length < NONCE + TAG )
    return undefined

  try {

    const cipher = createDecipheriv( 'aes-256-gcm', getKey(), data.subarray( 0, NONCE ), { authTagLength: TAG }).setAAD( Buffer.from( purpose ))

    cipher.setAuthTag( data.subarray( -TAG ))

    return Buffer.concat([ cipher.update( data.subarray( NONCE, -TAG )), cipher.final() ])

  }
  catch {

    return undefined

  }

}

/** Seals any value as a text that fits in a header, a cookie or an address. */

export function seal( value: unknown, purpose: Purpose ) {

  return sealBytes( gzipSync( JSON.stringify( value )), purpose ).toString( 'base64url' )

}

export function open<T>( sealed: string, purpose: Purpose ) {

  const data = openBytes( Buffer.from( sealed, 'base64url' ), purpose )

  return data && JSON.parse( gunzipSync( data ).toString()) as T

}

/** Turns an email address into a name that says nothing about it. */

export function hideName( name: string ) {

  return createHmac( 'sha256', getKey()).update( name ).digest( 'hex' ).slice( 0, 24 )

}
