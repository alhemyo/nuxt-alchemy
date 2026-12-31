import { isSlug } from '../../shared/addresses'
import { getStore } from './store'
import { getLocations } from './locations'
import { openFile } from './pages'
import { getField, setField } from '../../shared/fields'
import { checkInput } from './lists'
import { stringify } from 'yaml'
import { queryCollection } from '@nuxt/content/server'
import { findFieldSchema } from './schema'
import { describeNewPage } from './definitions'
import { writeYamlField } from './yaml'
import { addDraft, getDrafts, deleteDraft } from './drafts'
import { PUBLISHED_FIELD, hasPublishedSwitch } from './visibility'
import { findMovedPages } from './moved-pages'
import { removeOldAddresses } from './old-addresses'
import { writeCurrentFile } from './page-files'
import { createError } from 'h3'

import {
  getSlug,
  getFolder,
  getMovedId,
  getPagePath,
  getNewPageId
} from './page-ids'

import {
  isMove,
  PAGE_FIELD,
  getPageState,
  getPageDrafts,
  readPageDraft,
  getPageLanguages,
  readPublishedPage
} from './page-state'

import {
  getPagePaths,
  findCollection,
  getMainCollection,
  getEditableCollection
} from './collections'

import type { Editor } from './session'
import type { MovedAddress } from './page-state'
import type { H3Event } from 'h3'
import type { Collections } from '@nuxt/content'
import type { JsonSchema, DocumentRef, EditableCollection } from '../../types'

/** Without a schema of its own, a title still has to be one. */

const TITLE_SCHEMA: JsonSchema = { type: 'string', minLength: 1, maxLength: 200 }

/** Finds the main language of a collection that lets editors add and delete pages, or refuses. */

export function getPageCollection( name: string ) {

  const own  = findCollection( name )
  const main = getMainCollection( own ) ?? own

  if ( !main.hasPages )
    throw createError({ statusCode: 400, message: 'Pages can\'t be added or deleted here.' })

  return main

}

/** Finds the page behind a document in any language, or refuses. */

export function getMainPage({ id, collection }: DocumentRef ) {

  getPageCollection( collection )

  return getPageLanguages({ id, collection: getEditableCollection( collection ).name })[0]!

}

// ---- [ NEW PAGES ]

/**
 * Writes the file of a new page from what an editor filled in.
 *
 * @param isHidden Whether visitors shouldn't see it yet, also after publishing
 * @throws with a message for each field that needs attention
 */

export async function writeNewPage( event: H3Event, collection: EditableCollection, slug: string, values: unknown, isHidden = false ) {

  const { fields, empty, unfillable } = describeNewPage( collection.schema )

  if ( unfillable.length )
    throw createError({ statusCode: 400, message: 'New pages need something that can\'t be edited here. Ask a developer.' })

  const { id, problem } = await checkAddress( event, collection, slug )
  const problems        = problem ? { $slug: problem } : {} as Record<string, string>
  const content         = {}

  for ( const { field } of fields ) {

    const schema = findFieldSchema( collection.schema, field ) ?? TITLE_SCHEMA
    const result = checkInput( schema, getField( values, field ))

    if ( result.problem )
      problems[field] = result.problem
    else if ( result.value !== null )
      setField( content, field, result.value )

  }

  assertNoProblems( problems )

  for ( const [ field, value ] of Object.entries( empty ))
    setField( content, field, value )

  if ( isHidden && hasPublishedSwitch( collection ))
    setField( content, PUBLISHED_FIELD, false )

  return { id: id!, source: `---\n${stringify( content, { lineWidth: 0 })}---\n\n` }

}

/** Writes the file of a copy, from the page as the editor sees it. It starts in the main language only. */

export async function writeCopy( event: H3Event, original: DocumentRef, slug: string, { title, isHidden, withDrafts }: { title: string, isHidden?: boolean, withDrafts: boolean }) {

  const collection = getEditableCollection( original.collection )
  const schema     = findFieldSchema( collection.schema, 'title' ) ?? TITLE_SCHEMA

  const { id, problem }             = await checkAddress( event, collection, slug )
  const { value, problem: mistake } = checkInput( schema, title )

  assertNoProblems({ ...problem && { $slug: problem }, ...mistake && { title: mistake } })

  const { isGone } = getPageState( original, withDrafts )
  const current    = isGone ? undefined : await writeCurrentFile( original, withDrafts )
  const source     = current === undefined ? undefined : removeOldAddresses( original.id, current ) ?? current
  const file       = source === undefined ? undefined : openFile( original.id, source )
  const named      = file && writeYamlField( file.fields, [ 'title' ], value )
  const fields     = named !== undefined && isHidden && hasPublishedSwitch( collection ) ? writeYamlField( named, [ PUBLISHED_FIELD ], false ) : named

  if ( !file )
    throw createError({ statusCode: 404, message: 'This page no longer exists.' })

  if ( fields === undefined )
    throw createError({ statusCode: 422, message: 'This page can\'t be copied, because of how its file is written. Ask a developer.' })

  return { id: id!, source: file.write( fields ) }

}

function assertNoProblems( problems: Record<string, string> ) {

  if ( Object.keys( problems ).length )
    throw createError({ statusCode: 422, message: 'Some fields need your attention.', data: { problems } })

}

/**
 * Checks whether a page can have an address, and finds the id that goes with it.
 *
 * @param page The page that gets another address. Missing for a new one.
 */

export async function checkAddress( event: H3Event, collection: EditableCollection, slug: string, page?: DocumentRef ): Promise<{ id?: string, problem?: string }> {

  const id = isSlug( slug ) ? page ? findMovedId( page, collection, slug ) : getNewPageId( collection, slug ) : undefined

  if ( !id )
    return { problem: 'Use small Latin letters, numbers and single hyphens, such as "fresh-bread".' }

  const problem = await findAddressProblem( event, { id, collection: collection.name }, page )

  return problem ? { problem } : { id }

}

function findMovedId({ id }: DocumentRef, { sources }: EditableCollection, slug: string ) {

  const moved = getMovedId( id, slug )

  return getLocations( moved, sources ).length ? moved : undefined

}

/**
 * Finds out whether another page has an address, had it before, or is about to get it.
 *
 * @param page The page that wants it. Missing for a new one.
 * @returns a message for the editor, or undefined when the address is free
 */

export async function findAddressProblem( event: H3Event, reference: DocumentRef, page?: DocumentRef ) {

  const others = getDrafts().filter( draft => draft.field === PAGE_FIELD && draft.collection === reference.collection && draft.id !== page?.id )

  if ( others.some(({ id, value }) => isMove( value ) && getMovedId( id, value.to ) === reference.id ))
    return 'Another page already has this address.'

  const moved = await findMovedPages( event, getEditableCollection( reference.collection ), true )
  const owner = moved.find( item => getFolder( item.id ) === getFolder( reference.id ) && item.slugs.includes( getSlug( reference.id )))

  if ( owner && owner.id !== page?.id )
    return 'Another page had this address before, and old links lead there.'

  const isTaken = readPageDraft( reference ) || readPublishedPage( reference )?.action === 'create' || await isInBuild( event, reference )

  if ( !isTaken )
    return undefined

  // Until the next build, nothing can tell the old page from a new one

  const { isGone } = getPageState( reference, true )

  if ( owner && isGone )
    return 'This page had this address until just now. Try again in a few minutes.'

  return isGone ? 'A deleted page had this address until just now. Choose another one, or try again later.' : 'Another page already has this address.'

}

/** Looks in every language, as a translation without an original would otherwise join the new page. */

async function isInBuild( event: H3Event, reference: DocumentRef ) {

  const found = await Promise.all( getPageLanguages( reference ).map(({ id, collection }) => {

    const paths = getPagePaths( getPagePath( id ), getEditableCollection( collection ))

    return queryCollection( event, collection as keyof Collections ).where( 'path' as never, 'IN', paths ).count()

  }))

  return found.some( count => count > 0 )

}

// ---- [ DRAFTS ]

export function addPageDraft( reference: DocumentRef, source: string, editor: Editor ) {

  getStore().runTogether(() => {

    // Left over from an earlier page at this address, which a developer removed

    for ( const draft of getPageDrafts( reference ).filter( item => item.field !== PAGE_FIELD ))
      deleteDraft( draft )

    addDraft({ ...reference, field: PAGE_FIELD }, { action: 'create', source }, editor )

  })

}

/** Marks a page as deleted, for editors only. A page that was never published is gone right away. */

export async function deletePage( reference: DocumentRef, editor: Editor ) {

  const { isGone, isDraft, isDeleted } = getPageState( reference, true )

  if ( isGone || isDeleted )
    throw createError({ statusCode: 409, message: 'This page is already deleted.' })

  if ( isDraft ) {

    undoPage( reference )
    return

  }

  const files = await Promise.all( getPageLanguages( reference ).map( async item =>
    [ item.collection, await writeCurrentFile( item, false ) ] as const
  ))

  const sources = Object.fromEntries( files.filter(([ , source ]) => source !== undefined ))

  getStore().runTogether(() => {

    // It needs no other address any more

    if ( isMove( readPageDraft( reference )))
      deleteDraft({ ...reference, field: PAGE_FIELD })

    addDraft({ ...reference, field: PAGE_FIELD }, { action: 'delete', sources }, editor )

  })

}

/** Takes back what an editor did to a page as a whole. A new page goes with everything written on it. */

export function undoPage( reference: DocumentRef ) {

  if ( readPageDraft( reference )?.action === 'create' )
    getStore().runTogether(() => getPageDrafts( reference ).forEach( deleteDraft ))
  else
    deleteDraft({ ...reference, field: PAGE_FIELD })

}

// ---- [ ADDRESSES ]

/**
 * Changes the address of a published page, for editors only. Nothing moves until that is published.
 *
 * @param to The last part of the new address. The one the page has takes the change back.
 */

export function changeAddress( reference: DocumentRef, to: string, editor: Editor ) {

  const place = { ...reference, field: PAGE_FIELD }

  getStore().runTogether(() => {

    deleteDraft( place )

    if ( to !== getSlug( reference.id ))
      addDraft( place, { to, action: 'move' } satisfies MovedAddress, editor )

  })

}

/** Moves a page that was never published right away, with everything written on it so far. */

export function moveDraftPage( reference: DocumentRef, id: string ) {

  const from = getPageLanguages( reference )
  const to   = getPageLanguages({ ...reference, id })

  const { drafts, runTogether } = getStore()

  runTogether(() => from.forEach(( item, index ) => drafts.move( item, to[index]!.id )))

}
