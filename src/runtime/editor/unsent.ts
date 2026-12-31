import { baseUrl } from './images'
import { openPanel, showPanel } from './panels'
import { reportSave, runPending } from './state'
import { countUnsent, UNSENT_HEADER, NOTHING_UNSENT, UNSENT_LOST_HEADER } from '../shared/unsent'

import type { PublishIssue, PublishRequest } from '../types'

/**
 * Keeps changes in this browser for a while when drafts are on GitHub, which takes seconds for each save and allows
 * only so many. The server checks every change at once, and hands it back sealed. It gets all of them again with
 * every request, so pages show them right away, and a closed tab loses nothing.
 */

/** Changes are sent once nothing new came for a moment, but not more often than once a minute. */

const PAUSE    = 10_000
const INTERVAL = 60_000

const ENDPOINTS = '/api/_alchemy/'

/** After this many failures in a row, the editor should know. */

const MAX_FAILURES = 3

type Choice = Omit<PublishRequest, 'updatedAt'>

let key       = ''
let lastSent  = 0

/** What the browser had no room for. */

let held: string | undefined
let failures  = 0
let handleIssues: ( issues: PublishIssue[] ) => void = () => {}

let timer: ReturnType<typeof setTimeout> | undefined

/** Tells whether something waits here. */

export function hasUnsent() {

  return countUnsent( readUnsent()) > 0

}

export function onConflict( handle: typeof handleIssues ) {

  handleIssues = handle

}

/** @param email Each editor has their own changes, also when they share a browser */

export function startUnsent( email: string ) {

  key = `alchemy-unsent:${email}`

  const send = window.fetch.bind( window )

  window.fetch = ( input, init ) => carryUnsent( send, input, init )

  // What is left here when someone leaves is sent on their next visit, if this doesn't get through

  window.addEventListener( 'pagehide', () => {
    if ( hasUnsent())
      send( getAddress( 'send' ), { method: 'POST', keepalive: true, headers: { [UNSENT_HEADER]: readUnsent() } }).catch(() => undefined )
  })

  if ( hasUnsent())
    plan()

}

/**
 * Sends everything that waits here.
 *
 * @param choices Which version to keep of drafts that someone else changed too
 * @returns false when something still waits
 */

export async function sendUnsent( choices: Choice[] = []) {

  if ( !hasUnsent())
    return true

  try {

    await send( choices )

    return !hasUnsent()

  }
  catch {

    reportSave( 'error', 'Your changes are only in this browser for now.', { run: () => sendUnsent( choices ), label: 'Try again' })

    return false

  }

}

async function send( choices: Choice[] ) {

  clearTimeout( timer )

  const { issues } = await runPending(() => $fetch<{ issues: PublishIssue[] }>( `${ENDPOINTS}send`, { method: 'POST', body: { choices } }))

  handleIssues( issues )

  // The open list asks already

  if ( issues.length && openPanel.value !== 'publish' )
    reportSave( 'error', 'Someone else changed the same.', { run: showConflicts, label: 'Choose' })

}

function showConflicts() {

  reportSave( 'idle' )
  showPanel( 'publish' )

}

// ---- [ WAITING ]

function plan() {

  clearTimeout( timer )

  timer = setTimeout( sendLater, Math.max( PAUSE, lastSent + INTERVAL - Date.now()))

}

async function sendLater() {

  if ( !hasUnsent())
    return

  try {

    await send([])

    failures = 0

  }
  catch {

    failures++
    lastSent = Date.now()
    plan()

    if ( failures === MAX_FAILURES )
      reportSave( 'error', 'Your changes are only in this browser for now.', { run: () => sendUnsent(), label: 'Try again' })

  }

}

// ---- [ REQUESTS ]

/** Adds what waits to every request of this site, as its own endpoints can show content too. */

async function carryUnsent( send: typeof fetch, input: RequestInfo | URL, init?: RequestInit ) {

  const request  = new Request( input, init )
  const address  = new URL( request.url )
  const isChange = ![ 'GET', 'HEAD' ].includes( request.method )

  if ( address.origin !== window.location.origin )
    return send( input, init )

  if ( !isChange || !address.pathname.startsWith( getAddress( '' )))
    return send( addHeader( request ))

  // Each change starts from the answer to the one before, also in another tab

  return runAlone( async () => {

    const response = await send( addHeader( request ))
    const unsent   = response.headers.get( UNSENT_HEADER )

    if ( unsent !== null )
      keep( unsent, address.pathname === getAddress( 'send' ))

    if ( response.headers.has( UNSENT_LOST_HEADER ))
      reportSave( 'error', 'Changes that waited in this browser can\'t be read any more. Check your last ones.' )

    return response

  })

}

function addHeader( request: Request ) {

  request.headers.set( UNSENT_HEADER, readUnsent())

  return request

}

function keep( unsent: string, isSent: boolean ) {

  const isChanged = unsent !== readUnsent()

  try {

    if ( unsent === NOTHING_UNSENT )
      localStorage.removeItem( key )
    else
      localStorage.setItem( key, unsent )

    held = undefined

  }
  catch {

    // Without room for it, it has to last until it is sent

    held = unsent

  }

  if ( isSent )
    lastSent = Date.now()

  // What waits for a decision is only sent again together with it

  if ( unsent === NOTHING_UNSENT )
    clearTimeout( timer )
  else if ( isChanged && !isSent )
    plan()

}

let lastChange: Promise<unknown> = Promise.resolve()

function runAlone<T>( work: () => Promise<T> ): Promise<T> {

  // Only secure pages have locks, which is every site but one on a local network

  if ( navigator.locks )
    return navigator.locks.request( key, work ) as Promise<T>

  const result = lastChange.then( work )

  lastChange = result.catch(() => undefined )

  return result

}

function readUnsent() {

  try {

    return held ?? ( localStorage.getItem( key ) || NOTHING_UNSENT )

  }
  catch {

    return held ?? NOTHING_UNSENT

  }

}

function getAddress( name: string ) {

  return `${baseUrl.value.replace( /\/$/, '' )}${ENDPOINTS}${name}`

}
