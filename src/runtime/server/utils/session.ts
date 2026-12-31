import { getStore } from './store'
import { isInvited, getSiteOrigin, assertOwnOrigin } from './settings'
import { getCookie, setCookie, createError, deleteCookie } from 'h3'

import type { H3Event } from 'h3'

const WEEK        = 60 * 60 * 24 * 7
const HINT_COOKIE = 'alchemy-editor'

/** Used by developers who sign in without an account. Never accepted in production. */

export const LOCAL_EMAIL = 'developer@localhost'

export interface Editor {
  name:     string
  email:    string
  /** Address of their picture at Google or GitHub. */
  picture?: string
  /** The name of the assistant that acts for them, when it isn't them. */
  assistant?: string
}

/** Starts a session. The cookie holds its token. */

export function startSession( event: H3Event, editor: Editor ) {

  const token = getStore().sessions.start({ name: editor.name, email: editor.email, picture: editor.picture ?? '', expiresAt: Date.now() + WEEK * 1000 })

  setCookie( event, getSessionCookie( event ), token, { ...getCookieOptions( event ), httpOnly: true, maxAge: WEEK })

  // Tells the browser to load the editor. It grants nothing, so scripts may read it.

  setCookie( event, HINT_COOKIE, '1', { ...getCookieOptions( event ), maxAge: WEEK })

}

/** Requests of assistants, and the editors they act for. */

const assisted = new WeakMap<H3Event, Editor>()

/**
 * Lets a request see what an editor sees. Only call this after checking the token of an assistant. What it changes is
 * marked as its own.
 *
 * It belongs to this one event. A page that is rendered for the cache gets another, so no draft ends up there.
 */

export function actFor( event: H3Event, editor: Editor & { assistant: string }) {

  assisted.set( event, editor )

}

/**
 * Finds who is signed in, from this request's own cookie.
 *
 * Never store the answer in `event.context`. Nitro removes cookies before it renders a page for its
 * cache, but passes the context on, so a stored editor would put drafts into the public cache.
 */

export function getEditor( event: H3Event ): Editor | undefined {

  const helped = assisted.get( event )

  if ( helped )
    return helped

  const token = getCookie( event, getSessionCookie( event ))

  if ( !token )
    return undefined

  const session = getStore().sessions.find( token )

  // Checked on every request, so removing someone from the list takes effect at once

  if ( !session || !mayEdit( session.email, event ))
    return undefined

  return { name: session.name, email: session.email, ...session.picture && { picture: session.picture } }

}

/** Like `getEditor`, for endpoints that only editors may use. */

export function requireEditor( event: H3Event ) {

  if ( event.method !== 'GET' )
    assertOwnOrigin( event )

  const editor = getEditor( event )

  if ( !editor )
    throw createError({ statusCode: 401, message: 'You are signed out. Sign in again to continue.' })

  return editor

}

export function endSession( event: H3Event ) {

  const token = getCookie( event, getSessionCookie( event ))

  if ( token )
    getStore().sessions.remove( token )

  clearSessionCookies( event )

}

export function clearSessionCookies( event: H3Event ) {

  deleteCookie( event, getSessionCookie( event ), getCookieOptions( event ))
  deleteCookie( event, HINT_COOKIE, getCookieOptions( event ))

}

/** Tells whether a request may be an editor's, without asking the store. */

export function hasSessionCookie( event: H3Event ) {

  return Boolean( getCookie( event, getSessionCookie( event )))

}

export function getCookieOptions( event: H3Event ) {

  return { path: '/', secure: isSecure( event ), sameSite: 'lax' as const }

}

/** The `__Host-` prefix stops other subdomains from setting the cookie. It requires HTTPS. */

export function getCookieName( event: H3Event, name: string ) {

  return isSecure( event ) ? `__Host-${name}` : name

}

function getSessionCookie( event: H3Event ) {

  return getCookieName( event, 'alchemy-session' )

}

function isSecure( event: H3Event ) {

  return getSiteOrigin( event )?.startsWith( 'https:' ) ?? true

}

/** Tells whether someone may edit now. In development, that includes a developer without an account. */

export function mayEdit( email: string, event: H3Event ) {

  return isInvited( email, event ) || ( import.meta.dev && email === LOCAL_EMAIL )

}
