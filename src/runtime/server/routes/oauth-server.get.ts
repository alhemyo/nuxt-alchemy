import { defineEventHandler } from 'h3'
import { SCOPE, getAssistantAddresses } from '../utils/assistants'

/** Tells an assistant how to ask an editor for access. */

export default defineEventHandler( event => {

  const { allow, token, issuer } = getAssistantAddresses( event )

  return {
    issuer,
    token_endpoint:                                 token,
    scopes_supported:                               [ SCOPE ],
    grant_types_supported:                          [ 'authorization_code', 'refresh_token' ],
    authorization_endpoint:                         allow,
    response_types_supported:                       [ 'code' ],
    code_challenge_methods_supported:               [ 'S256' ],
    client_id_metadata_document_supported:          true,
    token_endpoint_auth_methods_supported:          [ 'none' ],
    authorization_response_iss_parameter_supported: true
  }

})
