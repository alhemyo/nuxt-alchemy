import { getEditor } from '../utils/session'
import { useStore } from '../utils/store'
import { getSettings } from '../utils/settings'
import { getGitHubApp } from '../utils/github'
import { useRuntimeConfig } from '#imports'
import { createConflict } from '../utils/lists'
import { hasPreviewCookie } from '../utils/previews'
import { defineNitroPlugin } from 'nitropack/runtime'
import { getHeader, setResponseHeader } from 'h3'
import { UNSENT_HEADER, UNSENT_LOST_HEADER, MAX_UNSENT_LENGTH } from '../../shared/unsent'

import {
  refresh,
  addUnsent,
  sealUnsent,
  createState,
  refreshLater,
  runWithState,
  getGitHubStore,
  getRequestState
} from '../utils/github-store'

import type { H3Event } from 'h3'
import type { RequestState } from '../utils/github-store'

/** How old drafts may be for people who work on them, and published values for visitors. */

const EDITOR_AGE  = 3000
const VISITOR_AGE = 10_000

/** Hosts that run a function for each request, and stop it as soon as it has answered. */

const IS_PAUSED = /netlify|vercel|lambda|amplify|azure|firebase|cloudflare/.test( import.meta.preset ?? '' )

/** Keeps drafts on GitHub, so a site needs no disk. When it keeps them in a database, this does nothing. */

export default defineNitroPlugin( nitroApp => {

  if ( getSettings().drafts !== 'github' || import.meta.prerender )
    return

  // A developer can work on such a site without the key

  if ( import.meta.dev && !getGitHubApp()) {
    console.info( '[alchemy] There is no GitHub App on this computer, so drafts stay in a local database.' )
    return
  }

  if ( !getGitHubApp())
    console.error( '[alchemy] Nobody can sign in yet, because drafts are kept on GitHub and there is no GitHub App. Set it up with `npx nuxt-alchemy setup`, or keep drafts on this server with `alchemy.drafts: \'database\'`.' )

  const { h3App, hooks }     = nitroApp
  const { handler }          = h3App
  const { onBeforeResponse } = h3App.options
  const events               = new WeakMap<RequestState, H3Event>()

  useStore( getGitHubStore )

  h3App.handler = event => {

    // While a page is made, its own requests belong to the one that asked for it

    if ( getRequestState())
      return handler( event )

    const state = createState()

    events.set( state, event )

    return runWithState( state, () => handler( event ))

  }

  hooks.hook( 'request', async event => {

    const state = getRequestState()

    if ( state && events.get( state ) === event )
      await prepare( event, state )

  })

  // Not a hook of Nitro, which would answer as if everything went well when this fails

  h3App.options.onBeforeResponse = async ( event, response ) => {

    const state = getRequestState()

    // Reading changes nothing, and a request that failed keeps nothing

    if ( state?.email && events.get( state ) === event && ![ 'GET', 'HEAD' ].includes( event.method ) && !( response.body instanceof Error ))
      await finish( event, state )

    await onBeforeResponse?.( event, response )

  }

})

async function prepare( event: H3Event, state: RequestState ) {

  if ( event.path.startsWith( useRuntimeConfig().app.buildAssetsDir ))
    return

  state.email = getEditor( event )?.email

  // Whatever needs an answer from GitHub fails later, and the rest still works

  if ( state.email || hasPreviewCookie( event ))
    await refresh( state, EDITOR_AGE ).catch(() => undefined )
  else
    await refreshLater( state, VISITOR_AGE, IS_PAUSED).catch(() => undefined )

  const unsent = state.email && getHeader( event, UNSENT_HEADER )

  if ( unsent && !addUnsent( state, unsent ) && event.method !== 'GET' )
    setResponseHeader( event, UNSENT_LOST_HEADER, '1' )

}

/** Lets the browser keep what changed, or sends it to GitHub when the browser can't. */

async function finish( event: H3Event, state: RequestState ) {

  const { store, records } = state

  const canWait = getHeader( event, UNSENT_HEADER ) !== undefined

  if ( records.isChanged && ( !canWait || records.files.size || sealUnsent( state ).length > MAX_UNSENT_LENGTH ))
    await store.save()

  const unsent = sealUnsent( state )

  // Someone else changed the same, and there is no place where this could wait for a decision

  if ( canWait ? unsent.length > MAX_UNSENT_LENGTH : records.changes.size )
    throw createConflict()

  if ( canWait )
    setResponseHeader( event, UNSENT_HEADER, unsent )

}
