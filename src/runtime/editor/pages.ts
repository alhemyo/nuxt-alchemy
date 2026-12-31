import { ref } from 'vue'
import { isEditMode } from '../shared/mode'
import { useNuxtApp } from '#imports'
import { suggestSlug } from '../shared/addresses'
import { forgetChange } from './undo'
import { createStarters } from './inputs'
import { SaveError, saveField, keepTimeZone, refreshContent, describeFailure } from './content'
import { editor, languages, reportSave, runPending } from './state'

import type { Draft, PageInfo, DocumentRef, PageCollection } from '../types'

/** Collections where editors can add, copy and delete pages. */

export const pageCollections = ref<PageCollection[]>([])

/** The page that is open, when it belongs to one of them. */

export const currentPage     = ref<PageInfo | null>( null )

/** Everything a request can say about a page. What it means depends on the method. */

interface PageRequest {
  id?:        string
  slug?:      string
  /** Id of the page to copy. */
  copy?:      string
  title?:     string
  values?:    unknown
  /** Keeps it from visitors after publishing too, until someone shows it. */
  isHidden?:  boolean
  /** Refuses to change the address of a page that is published by now. */
  isNew?:     boolean
  collection: string
}

interface SavedPage extends DocumentRef {
  path:    string
  locale?: string
  target:  'file' | 'draft'
  /** Whether it has another address right away, instead of after publishing. */
  isMoved?: boolean
}

interface SiteApp {
  $router: {
    push:         ( path: string ) => Promise<unknown>
    replace:      ( path: string ) => Promise<unknown>
    getRoutes:    () => { name?: unknown, path: string, redirect?: unknown }[]
    resolve:      ( path: string ) => { matched: unknown[] }
    currentRoute: { value: { path: string } }
  }
  $i18n?: { locale: string | { value: string }, defaultLocale?: string }
  $localePath?: ( path: string, locale?: string ) => string
}

// A dev server needs a moment to read a new file

const WAIT     = 300
const ATTEMPTS = 40

export function getSiteApp() {

  return useNuxtApp() as unknown as SiteApp

}

/** Finds the language of the page that is open. Without `@nuxtjs/i18n`, the address may start with it. */

export function findLocale() {

  const { $i18n, $router } = getSiteApp()

  if ( $i18n )
    return typeof $i18n.locale === 'string' ? $i18n.locale : $i18n.locale.value

  const [ , first ] = $router.currentRoute.value.path.split( '/' )

  return Object.values( languages.value ).find( locale => locale === first )

}

export async function loadPage() {

  if ( !pageCollections.value.length )
    return

  const path = getSiteApp().$router.currentRoute.value.path
  const page = await findPage( path )

  // Someone may have gone to another page meanwhile

  if ( path === getSiteApp().$router.currentRoute.value.path )
    currentPage.value = page

}

export async function findPage( path: string ) {

  const { page } = await $fetch<{ page: PageInfo | null }>( '/api/_alchemy/page', { query: { path } })

  return page

}

/** What a new page is called until someone gives it a title. Its address follows the title. */

const NEW_TITLE = 'New'
const NEW_SLUG  = /^new(-\d+)?$/

/** More pages with the same title would need one of their own. */

const MAX_SLUGS = 20

/**
 * Adds a page right away, with something in every field it needs.
 *
 * @returns undefined when a field needs a decision first, such as an image
 */

export async function addPage( collection: PageCollection ) {

  const values = createStarters( collection.fields, NEW_TITLE )

  return values && await savePage( 'POST', { values, isHidden: true, collection: collection.name }, 'new' )

}

/** Adds a copy of the open page, which can be told apart by its title. */

export async function copyPage({ id, title, collection }: PageInfo ) {

  const name = `${title} (copy)`

  await openPage( await savePage( 'POST', { collection, copy: id, title: name, isHidden: true }, suggestSlug( name ) || 'copy' ))

}

/** Gives a page another address, and goes there. For one that visitors see, that waits until it is published. */

export async function movePage({ id, collection }: DocumentRef, slug: string ) {

  const page = await savePage( 'PATCH', { id, slug, collection })

  if ( page.isMoved ) {
    await waitForFile( page )
    await goTo( page.path, page.locale, true )
  }

  await finish()

}

/** Gives a new page the address that goes with its first title. Whoever chose an address keeps it. */

export async function followTitle({ id, collection }: DocumentRef, title: string ) {

  const slug    = id.match( /([^/]+)\.md$/ )?.[1] ?? ''
  const isKnown = pageCollections.value.some( item => item.name === collection )
  const better  = suggestSlug( title )

  if ( !editor.value || !isKnown || !better || !NEW_SLUG.test( slug ) || NEW_SLUG.test( better ))
    return

  const isOpen = isCurrentPage({ id, collection })

  try {

    const { path, locale } = await savePage( 'PATCH', { id, collection, isNew: true }, better )

    // It was made at the old address

    forgetChange()

    if ( isOpen )
      await goTo( path, locale, true )

    await finish()

  }
  catch {

    // The page keeps the address it has. It may be published already.

    reportSave( 'saved' )

  }

}

/**
 * Sends a page to the server.
 *
 * @param slug The address to try first. When another page has it, it gets a number.
 * @throws {SaveError} with a message for each field that needs attention
 */

export async function savePage( method: 'POST' | 'PATCH', request: PageRequest, slug?: string ) {

  await keepTimeZone( request.collection, request.values )

  for ( let count = 1; slug && count < MAX_SLUGS; count++ ) {

    try {

      return await send( method, { ...request, slug: count > 1 ? `${slug}-${count}` : slug }) as SavedPage

    }
    catch ( error ) {

      const problems = Object.keys(( error as SaveError ).problems )

      if ( problems.join() !== '$slug' )
        throw error

    }

  }

  return await send( method, request ) as SavedPage

}

async function waitForFile({ path, target }: SavedPage ) {

  for ( let attempt = 0; target === 'file' && attempt < ATTEMPTS && !await findPage( path ); attempt++ )
    await new Promise( done => setTimeout( done, WAIT ))

}

/** Goes to a page that was just added, ready to edit. */

export async function openPage( page: SavedPage ) {

  await waitForFile( page )
  await goTo( page.path, page.locale )
  await finish()

  isEditMode.value = true

}

export async function goTo( path: string, locale: string | undefined, isSamePage = false ) {

  const { $router, $localePath } = getSiteApp()

  await $router[isSamePage ? 'replace' : 'push']( $localePath?.( path, locale ) ?? path )

}

/**
 * Shows a page to visitors, or hides it from them.
 *
 * @param previous The switch as it is stored. Without one, a page is shown.
 */

export async function showOnSite( reference: DocumentRef, isShown: boolean, previous: boolean | undefined ) {

  await saveField({ ...reference, field: 'published', value: isShown, previous: previous ?? null })
  await finish()

}

/** Deletes a page. Editors keep seeing it until that is published, unless it never was. */

export async function deletePage({ id, path, isNew, collection }: PageInfo ) {

  const { target } = await send( 'DELETE', { id, collection })

  if (( isNew || target === 'file' ) && isCurrentPage({ id, collection }))
    await leavePage( path )

  await finish()

}

/** Goes to the list a page was in, or home when there is none. */

export async function leavePage( path: string ) {

  const { $router, $localePath } = getSiteApp()

  const parent = path.replace( /\/[^/]+$/, '' ) || '/'
  const target = $router.resolve( parent ).matched.length ? parent : '/'

  isEditMode.value = false

  await $router.push( $localePath?.( target ) ?? target )

}

/** Tells whether a draft of a page is about the one that is open. */

export function isCurrentPage({ id, collection }: DocumentRef ) {

  return currentPage.value?.id === id && currentPage.value.collection === collection

}

/** Tells whether a draft is about a page as a whole, such as its removal. */

export function isPageDraft({ id, field, collection }: Draft, page: DocumentRef ) {

  return field === '$page' && id === page.id && collection === page.collection

}

async function finish() {

  await Promise.all([ refreshContent(), loadPage() ])
  reportSave( 'saved' )

}

async function send( method: 'POST' | 'PATCH' | 'DELETE', body: PageRequest ) {

  reportSave( 'saving' )

  try {

    return await runPending(() => $fetch<{ target: 'file' | 'draft' }>( '/api/_alchemy/page', { body, method }))

  }
  catch ( error ) {

    const failure = describeFailure( error )

    // Another address is tried next, or the form says it

    reportSave( failure.problems.$slug ? 'idle' : 'error', failure.problems.$slug ? '' : failure.message )
    throw failure

  }

}

/** Without signing in, everything goes to the content files, and nothing can be undone here. */

export function isFinal({ isNew }: PageInfo ) {

  return isNew || !editor.value

}
