import { requireEditor } from '../utils/session'
import { getAssistantAddresses } from '../utils/assistants'
import { endConnection, listConnections } from '../utils/connections'
import { getQuery, defineEventHandler } from 'h3'

/** Ends the connection of an assistant at once. */

export default defineEventHandler( async event => {

  const editor = requireEditor( event )

  await endConnection( editor, getQuery( event ).id )

  return { address: getAssistantAddresses( event ).address, connections: listConnections( editor ) }

})
