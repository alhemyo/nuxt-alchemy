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

    setResponseStatus( event, 400 )

    // Nobody is sent away without pressing something, or a link to this site could lead anywhere

    if ( request.redirect )
      return renderPlainPage( event, getSiteName( event ), `<h1>This assistant can't connect</h1>
      <p>It asked for something that this site doesn't know.</p>
      <a class="button" href="${escapeText( request.redirect )}">Go back to ${isOnComputer( request.redirect ) ? 'your assistant' : escapeText( new URL( request.redirect ).hostname )}</a>` )

    return renderPlainPage( event, getSiteName( event ), `<h1>This assistant can't connect</h1>
      <p>The site couldn't find out who is asking. Start again in your assistant.</p>` )

  }

  const { client, canChange, redirectUri } = request

  const host   = new URL( client.id ).hostname
  const target = new URL( redirectUri ).hostname
  const name   = getSiteName( event )

  // Any program on a computer can say that it is a known one

  const asking = isOnComputer( redirectUri )
    ? `A program on your computer asks for this. It says it is from ${host}. Only go on if you just started it.`
    : target === host ? `${host} asks for this.` : `${host} asks for this, and ${target} gets the access. Only go on if you know both.`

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
        ${canChange ? `<li class="can">Change texts and translate them, as drafts</li>
        <li>It can't publish anything, or delete pages</li>` : '<li>It can\'t change or publish anything</li>'}
      </ul>
      <form method="post">
        ${fields}
        <button class="button" name="answer" value="allow">Connect</button>
        <button class="back" name="answer" value="cancel">Cancel</button>
      </form>`, redirectUri )

})
