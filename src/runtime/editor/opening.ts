import { goTo, getSiteApp } from './pages'
import { isEditMode } from '../shared/mode'
import { pageRoutes } from '#alchemy/pages'
import { useNuxtApp } from '#imports'
import { shownFields } from '../shared/shown'
import { nextTick } from 'vue'
import { findNearestSpot } from './spots'
import { settle, hasUnsaved, reportSave } from './state'
import { closeBar, showPanel, showSettings } from './panels'
import { waitFor, startSteps, activateSpot } from './steps'

import type { Step } from './steps'
import type { Panel } from './panels'
import type { ContentPage } from '../types'

/** A transition that takes longer isn't waited for. */

const LONGEST_TRANSITION = 2000

/** A tab that isn't in front draws no frames at all. */

const LONGEST_FRAME = 1000

/**
 * Goes to a page and opens some of its fields, one after the other, ready to type.
 *
 * @param panel The list they were chosen from. It opens again after the last one.
 */

export async function openFields( page: ContentPage, steps: Step[], panel: Panel ) {

  await settle()

  if ( hasUnsaved())
    return

  if ( page.isShared )
    return openInSettings( steps, () => showSettings( 'site', page.locale ))

  closeBar()

  await settlePage(() => openPage( page ))
  await nextTick()

  isEditMode.value = true

  // The first one shows that the page is there. The others came with it.

  await waitFor(() => steps.some( isOnPage ))

  const shown  = steps.filter( isOnPage )
  const hidden = steps.filter( step => !isOnPage( step ))

  // What the page doesn't show is in its settings

  const openHidden = () => openInSettings( hidden, () => showSettings( 'page' ))

  if ( shown.length )
    await startSteps( shown, hidden.length ? openHidden : () => showPanel( panel ))
  else
    await openHidden()

}

/** Asks the page itself, as some editors take a moment to load. In a list, the page may only show the list. */

function isOnPage({ field, reference: { id, collection } }: Step ) {

  return [ ...shownFields.values() ].some( item => item.id === id && item.collection === collection && item.fields.some( shown => field === shown || field.startsWith( `${shown}.` )))

}

async function openInSettings( steps: Step[], show: () => void ) {

  show()

  const step    = steps[0]!
  const element = await waitFor(() => findNearestSpot( step.reference, step.field ))

  if ( element )
    await activateSpot( element, step )
  else
    reportSave( 'error', 'This isn\'t shown on this page. Open the page that has it, and change it there.' )

}

/**
 * Waits until a page is really there. After the site's own transition, Nuxt scrolls to the top, which would undo
 * scrolling to a field.
 */

async function settlePage( open: () => Promise<unknown> ) {

  const app  = useNuxtApp() as ReturnType<typeof useNuxtApp> & { '~transitionPromise'?: Promise<void> }
  const path = getSiteApp().$router.currentRoute.value.path

  let isLoaded = false

  const stop = app.hook( 'page:loading:end', () => void ( isLoaded = true ))

  await open()

  if ( getSiteApp().$router.currentRoute.value.path !== path ) {

    await waitFor(() => isLoaded )

    // Nuxt waits for the same, and scrolls in the next frame. How long that takes depends on the computer.

    await Promise.race([ app['~transitionPromise'], wait( LONGEST_TRANSITION ) ])
    await Promise.race([ waitForFrame(), wait( LONGEST_FRAME ) ])
    await wait( 0 )

  }

  stop()

}

function wait( time: number ) {

  return new Promise( done => setTimeout( done, time ))

}

function waitForFrame() {

  return new Promise( done => requestAnimationFrame( done ))

}

/** Goes to the page, unless its content is a part of several pages. Then it may be on the one that is open. */

async function openPage({ name, path, locale }: ContentPage ) {

  if ( path !== undefined )
    return goTo( path, locale )

  const routes = pageRoutes[name] ?? []
  const route  = routes.find( item => item.locale === locale ) ?? routes[0]

  // With the i18n module, each language has a complete address

  if ( route?.locale )
    await getSiteApp().$router.push( route.path )
  else if ( route )
    await goTo( route.path, locale )

}
