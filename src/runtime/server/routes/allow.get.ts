import { getEditor } from '../utils/session'
import { getSettings } from '../utils/settings'
import { isOnComputer } from '../utils/assistant-client'
import { getAssistantAddresses } from '../utils/assistants'
import { ALLOW_FIELDS, readAllowRequest } from '../utils/allow'
import { escapeText, getSiteName, renderPlainPage } from '../utils/plain-page'
import { getQuery, sendRedirect, setResponseStatus, defineEventHandler } from 'h3'

/** The page where an editor lets an assistant connect to the site. */

export default defineEventHandler( async event => {

  getAssistantAddresses( event )

  const editor = getEditor( event )

  // Comes back here afterwards. Only then is anything loaded that the address names.

  if ( !editor )
    return sendRedirect( event, `${getSettings( event ).loginPath}?to=${encodeURIComponent( event.path )}` )

  const query   = getQuery( event )
  const request = await readAllowRequest( event, query )

  if ( 'problem' in request ) {

    if ( request.redirect )
      return sendRedirect( event, request.redirect )

    setResponseStatus( event, 400 )

    return renderPlainPage( event, getSiteName( event ), `<h1>This assistant can't connect</h1>
      <p>The site couldn't find out who is asking. Start again in your assistant.</p>` )

  }

  const { client, redirectUri } = request

  const host = new URL( client.id ).hostname
  const name = getSiteName( event )

  // Any program on a computer can say that it is a known one

  const asking = isOnComputer( redirectUri )
    ? `A program on your computer asks for this. It says it is from ${host}. Only go on if you just started it.`
    : `${host} asks for this.`

  const fields = ALLOW_FIELDS
    .filter( field => typeof query[field] === 'string' )
    .map( field => `<input type="hidden" name="${field}" value="${escapeText( String( query[field] ))}">` )
    .join( '\n        ' )

  return renderPlainPage( event, `Connect to ${name}`, `<div class="intro">
        <h1>Connect ${escapeText( client.name )} to ${escapeText( name )}?</h1>
        <p class="small">${escapeText( asking )} You are signed in as ${escapeText( editor.name )}.</p>
      </div>
      <ul>
        <li class="can">Read the content, with everyone's drafts</li>
        <li>It can't change or publish anything</li>
      </ul>
      <form method="post">
        ${fields}
        <button class="button" name="answer" value="allow">Connect</button>
        <button class="back" name="answer" value="cancel">Cancel</button>
      </form>`, redirectUri )

})
