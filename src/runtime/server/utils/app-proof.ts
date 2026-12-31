import { createSign } from 'node:crypto'

/**
 * Signs a short statement that someone holds the key of a GitHub App.
 *
 * @throws when the key can't be read
 */

export function signAppProof( appId: string, privateKey: string ) {

  const now     = Math.floor( Date.now() / 1000 )
  const encode  = ( value: object ) => Buffer.from( JSON.stringify( value )).toString( 'base64url' )
  const content = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({ iat: now - 60, exp: now + 540, iss: appId })}`

  return `${content}.${createSign( 'RSA-SHA256' ).update( content ).sign( privateKey, 'base64url' )}`

}
