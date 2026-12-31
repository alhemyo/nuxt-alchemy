import { requireEditor } from '../utils/session'
import { startConnection } from '../utils/connections'
import { getAssistantAddresses } from '../utils/assistants'
import { getReturnUrl, readAllowRequest } from '../utils/allow'
import { readBody, createError, sendRedirect, defineEventHandler } from 'h3'

/** Receives what an editor decided, and takes them back to their assistant. */

export default defineEventHandler( async event => {

  const { address } = getAssistantAddresses( event )

  // Also refuses a form on another website, which could press the button for them

  const editor  = requireEditor( event )
  const values  = await readBody<Record<string, unknown>>( event ) ?? {}
  const request = await readAllowRequest( event, values )

  if ( 'problem' in request ) {

    if ( request.redirect )
      return sendRedirect( event, request.redirect, 303 )

    throw createError({ statusCode: 400, message: 'This assistant can\'t connect. Start again there.' })

  }

  const { state, client, canChange, challenge, redirectUri } = request

  if ( values.answer !== 'allow' )
    return sendRedirect( event, getReturnUrl( event, redirectUri, { state, error: 'access_denied' }), 303 )

  const code = await startConnection( editor, client, { canChange, challenge, redirectUri, resource: address })

  return sendRedirect( event, getReturnUrl( event, redirectUri, { code, state }), 303 )

})
