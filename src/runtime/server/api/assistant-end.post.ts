import { endByToken } from '../utils/connections'
import { readAssistantForm } from '../utils/assistant-form'
import { createError, defineEventHandler } from 'h3'
import { getAssistantAddresses } from '../utils/assistants'

/** Ends a connection when someone disconnected on the assistant's side. */

export default defineEventHandler( async event => {

  getAssistantAddresses( event )

  const read = await readAssistantForm( event )

  if ( !read )
    throw createError({ statusCode: 400, message: 'The request is incomplete.' })

  await endByToken( read( 'token' ), read( 'client_id' ))

  // The answer is the same for a token that nobody knows, so guessing says nothing

  return {}

})
