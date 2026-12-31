import { getLoginApp } from '../utils/login'
import { getQuery, defineEventHandler } from 'h3'
import { getSafePath, getSettings, getSiteOrigin } from '../utils/settings'
import { escapeText, getSiteName, renderPlainPage } from '../utils/plain-page'

const PROBLEMS: Record<string, string> = {
  'setup':       'Sign-in isn\'t set up for this site yet.',
  'failed':      'Your account couldn\'t be confirmed. Try again.',
  'expired':     'That sign-in took too long or was interrupted. Try again.',
  'not-invited': 'This account can\'t edit this site. Try another account, or ask the site\'s developer for access.'
}

/** Only those that the site is set up for are shown. */

const PROVIDERS = [ { id: 'google', name: 'Google' }, { id: 'github', name: 'GitHub' } ] as const

/** The page where an editor signs in. */

export default defineEventHandler( event => {

  const { to, problem } = getQuery( event )
  const origin          = getSiteOrigin( event ) ?? 'http://localhost'
  const path            = getSafePath( to, origin )
  const name            = getSiteName( event )
  const providers       = PROVIDERS.filter( provider => getLoginApp( event, provider.id ))
  const isForAssistant  = path.startsWith( `${getSettings( event ).loginPath}/allow?` )
  const canSignIn       = providers.length > 0 || import.meta.dev
  const message         = canSignIn ? PROBLEMS[String( problem )] : PROBLEMS.setup

  const links = providers
    .map(({ id, name }) => `<a class="button" href="/api/_alchemy/${id}/login?to=${encodeURIComponent( path )}">Sign in with ${name}</a>` )
    .join( '\n      ' )

  const local = import.meta.dev
    ? `<form method="post" action="/api/_alchemy/local-login?to=${encodeURIComponent( path )}"><button class="button">Sign in as developer</button></form>`
    : ''

  return renderPlainPage( event, `Sign in to ${name}`, `<h1>${escapeText( name )}</h1>
      ${message ? `<p role="alert">${message}</p>` : ''}
      ${links}
      ${local}
      ${isForAssistant ? '<p class="small">Sign in to connect your assistant.</p>' : `<a class="back" href="${escapeText( path )}">Back to the site</a>`}` )

})
