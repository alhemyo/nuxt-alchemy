import { getStore } from './store'
import { getGitHubApp } from './github'
import { createLoginAttempt, readLoginAttempt } from './login-attempt'
import { startSession, getCookieName, getCookieOptions } from './session'
import { isInvited, getSettings, getSafePath, getSiteOrigin } from './settings'

import {
  getQuery,
  getCookie,
  setCookie,
  deleteCookie,
  sendRedirect
} from 'h3'

import type { H3Event } from 'h3'
import type { LoginApp, LoginAttempt, LoginProfile, LoginProvider } from './login-attempt'

/** Lives as long as someone reasonably needs to choose an account. */

const LOGIN_MINUTES = 10

/**
 * Collects what signing in with a provider needs.
 *
 * @returns undefined when the site isn't set up for it
 */

export function getLoginApp( event: H3Event, provider: LoginProvider ): LoginApp | undefined {

  const settings                   = getSettings( event )
  const origin                     = getSiteOrigin( event )
  const { clientId, clientSecret } = settings[provider] ?? {}

  if ( !clientId || !clientSecret || !origin )
    return undefined

  // Nobody should sign in to a site that has no place for their changes

  if ( !import.meta.dev && settings.drafts === 'github' && !getGitHubApp( event ))
    return undefined

  return { origin, clientId, clientSecret, redirectUri: `${origin}/api/_alchemy/${provider}/callback` }

}

/**
 * Sends someone to a provider, and remembers in their browser which login this was.
 *
 * @param getUrl Finds the provider's page
 */

export function startLogin( event: H3Event, provider: LoginProvider, getUrl: ( app: LoginApp, attempt: LoginAttempt ) => string ) {

  const app = getLoginApp( event, provider )

  if ( !app )
    return sendRedirect( event, getLoginUrl( event, 'setup' ))

  const attempt = createLoginAttempt( provider, getSafePath( getQuery( event ).to, app.origin ))

  setCookie( event, getCookieName( event, 'alchemy-login' ), JSON.stringify( attempt ), {
    ...getCookieOptions( event ),
    maxAge:   LOGIN_MINUTES * 60,
    httpOnly: true
  })

  return sendRedirect( event, getUrl( app, attempt ))

}

/**
 * Receives someone back from a provider and starts their session.
 *
 * @param getProfile Exchanges the provider's code for who they are
 */

export async function finishLogin( event: H3Event, provider: LoginProvider, getProfile: ( app: LoginApp, code: string, attempt: LoginAttempt ) => Promise<LoginProfile | undefined> ) {

  const app             = getLoginApp( event, provider )
  const cookie          = getCookieName( event, 'alchemy-login' )
  const attempt         = readLoginAttempt( provider, getCookie( event, cookie ))
  const { code, state } = getQuery( event )

  // Each attempt works once

  deleteCookie( event, cookie, getCookieOptions( event ))

  if ( !app )
    return sendRedirect( event, getLoginUrl( event, 'setup' ))

  // Without this check, another website could sign someone in to an account that isn't theirs

  if ( !attempt || attempt.state !== state || typeof code !== 'string' )
    return sendRedirect( event, getLoginUrl( event, 'expired' ))

  const profile = await getProfile( app, code, attempt ).catch(() => undefined )

  if ( !profile )
    return sendRedirect( event, getLoginUrl( event, 'failed' ))

  const email = profile.emails.find( item => isInvited( item, event ))

  if ( !email )
    return sendRedirect( event, getLoginUrl( event, 'not-invited' ))

  const store = getStore()

  await store.refresh()

  if ( !claimAccount( provider, email, profile ))
    return sendRedirect( event, getLoginUrl( event, 'not-invited' ))

  await store.save({ email })

  startSession( event, { email, name: profile.name, picture: profile.picture })

  // The cookie can be edited in the browser, so its address is checked again

  return sendRedirect( event, getSafePath( attempt.to, app.origin ))

}

/**
 * Ties an invited address to the first account at a provider that uses it.
 *
 * An address can later belong to someone else, while the account's id never changes.
 *
 * Keeps their picture too, which others see next to their drafts.
 *
 * @returns false when the address already belongs to another account there
 */

function claimAccount( provider: LoginProvider, email: string, { id, picture = '' }: LoginProfile ) {

  const { accounts, runTogether } = getStore()

  return runTogether(() => {

    const { googleId = '', githubId = '' } = accounts.find( email ) ?? {}
    const known                            = provider === 'github' ? githubId : googleId

    if ( known && known !== id )
      return false

    accounts.save({ email, picture, googleId, githubId, [`${provider}Id`]: id })

    return true

  })

}

/** Address of the login page, with a problem to explain. */

function getLoginUrl( event: H3Event, problem: string ) {

  return `${getSettings( event ).loginPath}?problem=${problem}`

}
