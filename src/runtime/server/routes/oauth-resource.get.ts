import { defineEventHandler } from 'h3'
import { SCOPE, getAssistantAddresses } from '../utils/assistants'

/** Tells an assistant who lets it in. */

export default defineEventHandler( event => {

  const { issuer, address } = getAssistantAddresses( event )

  return { resource: address, scopes_supported: [ SCOPE ], authorization_servers: [ issuer ], bearer_methods_supported: [ 'header' ] }

})
