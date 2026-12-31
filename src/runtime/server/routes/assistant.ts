import { actFor } from '../utils/session'
import { getSiteName } from '../utils/plain-page'
import { answerMessage, getNeededScope } from '../utils/assistant-messages'
import { findConnection } from '../utils/connections'
import { readLimitedBody } from '../utils/limited-body'
import { SCOPES, getScope, getResourceUrl, getAssistantAddresses } from '../utils/assistants'

import {
  getHeader,
  sendNoContent,
  setResponseHeader,
  setResponseStatus,
  defineEventHandler
} from 'h3'

/** Enough for many long texts at once. */

const MAX_SIZE = 2_000_000

/** The address of the site for assistants. Only the ones that an editor connected get an answer. */

export default defineEventHandler( async event => {

  const { address } = getAssistantAddresses( event )

  setResponseHeader( event, 'cache-control', 'private, no-store' )

  const refuse = ( status: number, error: string ) => {
    setResponseStatus( event, status )
    return { error }
  }

  const ask = ( problem?: string ) =>
    setResponseHeader( event, 'www-authenticate', `Bearer ${problem ? `error="${problem}", ` : ''}resource_metadata="${getResourceUrl( address )}", scope="${SCOPES.join( ' ' )}"` )

  const connection = await findConnection( event )

  if ( !connection ) {

    // Tells the assistant where to ask for access. One that had a token has to ask again.

    ask( getHeader( event, 'authorization' ) ? 'invalid_token' : undefined )

    return refuse( 401, 'unauthorized' )

  }

  const origin = getHeader( event, 'origin' )

  if ( origin && ![ address, connection.clientId ].some( item => new URL( item ).origin === origin ))
    return refuse( 403, 'wrong_origin' )

  if ( event.method !== 'POST' ) {

    setResponseHeader( event, 'allow', 'POST' )

    return refuse( 405, 'method_not_allowed' )

  }

  const text = await readLimitedBody( event, MAX_SIZE )

  if ( text === undefined )
    return refuse( 413, 'too_large' )

  const message = parse( text )
  const scope   = getNeededScope( message )

  // The editor only let it read. It can ask them for more.

  if ( scope && !getScope( connection ).split( ' ' ).includes( scope )) {

    ask( 'insufficient_scope' )

    return refuse( 403, 'insufficient_scope' )

  }

  actFor( event, { name: connection.editorName, email: connection.editorEmail, assistant: connection.name })

  const headers = Object.fromEntries([ 'mcp-name', 'mcp-method', 'mcp-protocol-version' ].map( name => [ name, getHeader( event, name ) ]))

  const { body, status } = await answerMessage( event, getSiteName( event ), message, headers )

  if ( !body )
    return sendNoContent( event, status )

  setResponseStatus( event, status )

  return body

})

function parse( text: string ) {

  try {

    return JSON.parse( text ) as unknown

  }
  catch {

    return undefined

  }

}
