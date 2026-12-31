import { actFor } from '../utils/session'
import { getSiteName } from '../utils/plain-page'
import { answerMessage } from '../utils/assistant-messages'
import { findConnection } from '../utils/connections'
import { getResourceUrl, SCOPE, getAssistantAddresses } from '../utils/assistants'

import {
  getHeader,
  readRawBody,
  sendNoContent,
  setResponseHeader,
  setResponseStatus,
  defineEventHandler
} from 'h3'

/** The address of the site for assistants. Only the ones that an editor connected get an answer. */

export default defineEventHandler( async event => {

  const { address } = getAssistantAddresses( event )

  setResponseHeader( event, 'cache-control', 'private, no-store' )

  const refuse = ( status: number, error: string ) => {
    setResponseStatus( event, status )
    return { error }
  }

  const connection = await findConnection( event )

  if ( !connection ) {

    // Tells the assistant where to ask for access. One that had a token has to ask again.

    const problem = getHeader( event, 'authorization' ) ? 'error="invalid_token", ' : ''

    setResponseHeader( event, 'www-authenticate', `Bearer ${problem}resource_metadata="${getResourceUrl( address )}", scope="${SCOPE}"` )

    return refuse( 401, 'unauthorized' )

  }

  const origin = getHeader( event, 'origin' )

  if ( origin && ![ address, connection.clientId ].some( item => new URL( item ).origin === origin ))
    return refuse( 403, 'wrong_origin' )

  if ( event.method !== 'POST' ) {

    setResponseHeader( event, 'allow', 'POST' )

    return refuse( 405, 'method_not_allowed' )

  }

  actFor( event, { name: connection.editorName, email: connection.editorEmail })

  const headers = Object.fromEntries([ 'mcp-name', 'mcp-method', 'mcp-protocol-version' ].map( name => [ name, getHeader( event, name ) ]))

  const { body, status } = await answerMessage( event, getSiteName( event ), parse( await readRawBody( event )), headers )

  if ( !body )
    return sendNoContent( event, status )

  setResponseStatus( event, status )

  return body

})

function parse( text: string | undefined ) {

  try {

    return JSON.parse( text ?? '' ) as unknown

  }
  catch {

    return undefined

  }

}
