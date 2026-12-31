import { getStore } from './store'
import { randomBytes } from 'node:crypto'
import { getCookie, setCookie, deleteCookie } from 'h3'
import { mayEdit, getCookieName, getCookieOptions } from './session'

import type { Editor } from './session'
import type { H3Event } from 'h3'
import type { PreviewLink } from '../../types'
import type { StoredPreview } from './store'

const LIFETIME    = 60 * 60 * 24 * 7
const COOKIE      = 'alchemy-preview'
const HINT_COOKIE = 'alchemy-previewing'

// ---- [ LINKS ]

/** Finds the link an editor shares now. */

export function getPreviewLink({ email }: Editor ): PreviewLink | null {

  const link = getStore().previews.findOf( email )

  return link && isValid( link ) ? { key: link.key, expiresAt: link.expiresAt } : null

}

/**
 * Makes a link that shows the drafts to anyone who has it. An editor has one at a time, and gets the same one
 * until it ends.
 *
 * The key is stored as it is, so the editor can copy it again. It opens nothing but the drafts, which are in the
 * same place.
 */

export function createPreviewLink( editor: Editor ): PreviewLink {

  const { previews, runTogether } = getStore()

  return runTogether(() => {

    const known = getPreviewLink( editor )

    if ( known )
      return known

    const link = { key: randomBytes( 32 ).toString( 'base64url' ), expiresAt: Date.now() + LIFETIME * 1000 }

    previews.removeOf( editor.email )
    previews.removeExpired()
    previews.add({ ...link, editorEmail: editor.email })

    return link

  })

}

/** Ends a link at once, also for those who opened it before. */

export function withdrawPreviewLink({ email }: Editor ) {

  getStore().previews.removeOf( email )

}

// ---- [ VISITS ]

/**
 * Finds out whether someone came with a link that still works, from this request's own cookie. Like a session,
 * the answer must never be stored in `event.context`.
 */

export function hasPreview( event: H3Event ) {

  return findExpiry( getCookie( event, getCookieName( event, COOKIE )), event ) !== undefined

}

/**
 * Lets someone look at the drafts.
 *
 * @returns false when the link no longer works
 */

export function startPreview( event: H3Event, key: string ) {

  const expiresAt = findExpiry( key, event )

  if ( expiresAt === undefined )
    return false

  const options = { ...getCookieOptions( event ), expires: new Date( expiresAt ) }

  setCookie( event, getCookieName( event, COOKIE ), key, { ...options, httpOnly: true })

  // Tells the browser to load the note about it. It grants nothing, so scripts may read it.

  setCookie( event, getCookieName( event, HINT_COOKIE ), '1', options )

  return true

}

export function endPreview( event: H3Event ) {

  for ( const name of [ COOKIE, HINT_COOKIE ])
    deleteCookie( event, getCookieName( event, name ), getCookieOptions( event ))

}

/** Tells whether a request may come from someone with a link, without asking the store. */

export function hasPreviewCookie( event: H3Event ) {

  return Boolean( getCookie( event, getCookieName( event, COOKIE )))

}

function findExpiry( key: string | undefined, event: H3Event ) {

  if ( !key )
    return undefined

  const link = getStore().previews.find( key )

  // The links of someone who may no longer edit end with their access

  return link && isValid( link ) && mayEdit( link.editorEmail, event ) ? link.expiresAt : undefined

}

function isValid({ expiresAt }: StoredPreview ) {

  return expiresAt > Date.now()

}
