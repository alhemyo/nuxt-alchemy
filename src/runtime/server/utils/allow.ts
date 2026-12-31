import { DRAFTING, getAssistantAddresses } from './assistants'
import { loadClient, hasRedirectUri } from './assistant-client'

import type { H3Event } from 'h3'
import type { AssistantClient } from './assistant-client'

/** What an assistant asks for. */

export interface AllowRequest {
  state?:      string
  client:      AssistantClient
  /** Whether it wants to make drafts, and not only read. */
  canChange:   boolean
  challenge:   string
  redirectUri: string
}

/** What the page keeps, to ask the same again when someone presses a button. */

export const ALLOW_FIELDS = [ 'state', 'scope', 'resource', 'client_id', 'redirect_uri', 'response_type', 'code_challenge', 'code_challenge_method' ] as const

/** Why nothing can be allowed. With an address, the assistant itself has to know. */

export interface AllowProblem {
  problem:   string
  redirect?: string
}

/** Checks what an assistant asks for. Until it is known where it may send someone, they stay here. */

export async function readAllowRequest( event: H3Event, values: Record<string, unknown> ): Promise<AllowRequest | AllowProblem> {

  const client      = await loadClient( values.client_id )
  const redirectUri = values.redirect_uri

  if ( !client )
    return { problem: 'client' }

  if ( !hasRedirectUri( client, redirectUri ))
    return { problem: 'address' }

  const state  = typeof values.state === 'string' ? values.state : undefined
  const refuse = ( error: string ) => ({ problem: error, redirect: getReturnUrl( event, redirectUri, { error, state }) })

  if ( values.response_type !== 'code' )
    return refuse( 'unsupported_response_type' )

  if ( typeof values.code_challenge !== 'string' || !/^[\w-]{43}$/.test( values.code_challenge ) || values.code_challenge_method !== 'S256' )
    return refuse( 'invalid_request' )

  // The tokens are only good for this address, so an assistant can't be tricked into using them elsewhere

  if ( values.resource !== undefined && values.resource !== getAssistantAddresses( event ).address )
    return refuse( 'invalid_target' )

  // One that doesn't say what it needs gets everything there is. The page says what that is.

  const canChange = typeof values.scope !== 'string' || !values.scope.trim() || values.scope.split( ' ' ).includes( DRAFTING )

  return { state, client, canChange, redirectUri, challenge: values.code_challenge }

}

/** Writes the address that takes someone back to their assistant. It says which site answers. */

export function getReturnUrl( event: H3Event, address: string, answer: Record<string, string | undefined> ) {

  const url = new URL( address )

  for ( const [ name, value ] of Object.entries({ ...answer, iss: getAssistantAddresses( event ).issuer })) {
    if ( value !== undefined )
      url.searchParams.set( name, value )
  }

  return url.href

}
