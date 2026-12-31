import { getEditor } from '../utils/session'
import { listConnections } from '../utils/connections'
import { createError, defineEventHandler } from 'h3'
import { getAssistantAddresses } from '../utils/assistants'

/** Lists the assistants that an editor connected, and the address for another one. */

export default defineEventHandler( event => {

  const editor = getEditor( event )

  // In development, nobody has to sign in before they see the address

  if ( !editor && !import.meta.dev )
    throw createError({ statusCode: 401, message: 'You are signed out. Sign in again to continue.' })

  return { address: getAssistantAddresses( event ).address, connections: editor ? listConnections( editor ) : [] }

})
