import { getAssistantAddresses } from '../utils/assistants'
import { renewTokens, exchangeCode } from '../utils/connections'
import { readAssistantForm } from '../utils/assistant-form'
import { setResponseHeader, setResponseStatus, defineEventHandler } from 'h3'

/** Gives an assistant its tokens, for the code it got or for its last ones. */

export default defineEventHandler( async event => {

  getAssistantAddresses( event )
  setResponseHeader( event, 'cache-control', 'no-store' )

  const refuse = ( error: string, status = 400 ) => {
    setResponseStatus( event, status )
    return { error }
  }

  const read = await readAssistantForm( event )

  if ( !read )
    return refuse( 'invalid_request' )

  const clientId = read( 'client_id' )
  const resource = read( 'resource' ) || undefined

  try {

    switch ( read( 'grant_type' )) {

      case 'authorization_code':
        return await exchangeCode( event, { clientId, resource, code: read( 'code' ), verifier: read( 'code_verifier' ), redirectUri: read( 'redirect_uri' ) }) ?? refuse( 'invalid_grant' )

      case 'refresh_token':
        return await renewTokens( event, { clientId, resource, token: read( 'refresh_token' ) }) ?? refuse( 'invalid_grant' )

      default:
        return refuse( 'unsupported_grant_type' )

    }

  }
  catch {

    // An assistant that hears the token is wrong would forget it, so it has to know that this is about something else

    return refuse( 'temporarily_unavailable', 503 )

  }

})
