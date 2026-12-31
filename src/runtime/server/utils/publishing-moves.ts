import { posix } from 'node:path'
import { findFile } from './repository-files'
import { getStore } from './store'
import { PAGE_FIELD, getPageLanguages } from './page-state'
import { noteOldAddress, readOldAddresses } from './old-addresses'
import { getDrafts } from './drafts'
import { getSlug, getMovedId } from './page-ids'
import { UNSAFE_FILE, createIssue } from './issues'
import { findDefinition } from '../../shared/definitions'
import { getFieldDefinitions } from './definitions'
import { findFieldChanges } from './history-changes'
import { readRepositoryFile } from './github'
import { getPath, getEditableCollection } from './collections'
import { createLinkWriter, writeFileLinks, writeTextLinks, writeValueLinks } from './page-links'

import type { Plan } from './publishing'
import type { Change } from './issues'
import type { KeptDraft } from './store'
import type { LinkWriter } from './page-links'
import type { Head, GitHubApp } from './github'
import type { Draft, DocumentRef } from '../../types'
import type { CreatedPage, DeletedPage, MovedAddress } from './page-state'

/** A page on its way to another address. */

export interface Move {
  change:  Change
  /** The page at its new address, in the main language. */
  target:  DocumentRef
  /** Whether an earlier attempt succeeded, but its answer got lost. */
  isDone?: boolean
}

/** A page at its new address, with its files by collection. */

export interface PlannedMove extends Move {
  sources: Record<string, string>
}

/** Finds the pages that move, and those that did already. */

export function findMoves( app: GitHubApp, head: Head, changes: Change[] ) {

  return Promise.all( changes.map<Promise<Move>>( async change => {

    const { to } = change.value as MovedAddress

    const collection     = getEditableCollection( change.collection )
    const target         = { id: getMovedId( change.id, to ), collection: change.collection }
    const [ file, next ] = await Promise.all([ findFile( app, head, change, collection ), findFile( app, head, target, collection ) ])

    const isDone = file?.source === undefined && next?.source !== undefined && readOldAddresses( target.id, next.source ).includes( getSlug( change.id ))

    return { change, target, isDone }

  }))

}

/** Finds where the file of a document is by now, for one that moved in an earlier attempt. */

export function findPlace( reference: DocumentRef, moves: Move[] ): DocumentRef {

  const move = moves.find( item => item.isDone && getPageLanguages( item.change ).some( page => page.id === reference.id && page.collection === reference.collection ))

  return move && getPageLanguages( move.target ).find( page => page.collection === reference.collection ) || reference

}

export function createMoveWriter( changes: Change[] ) {

  return createLinkWriter( changes.map( change => ({ to: ( change.value as MovedAddress ).to, path: getPath( change ) })))

}

// ---- [ PLANNING ]

/** Changes the links to pages that move, in the newest version of each file that has one. */

export async function planLinks( plan: Plan, app: GitHubApp, head: Head, linking: DocumentRef[], moves: Move[] ) {

  const write = createMoveWriter( moves.map( move => move.change ))

  await Promise.all( linking.map( async ({ id, collection: name }) => {

    const collection = getEditableCollection( name )
    const file       = await findFile( app, head, findPlace({ id, collection: name }, moves ), collection )
    const planned    = file && plan.files.get( file.path )

    // A draft that isn't published now, or a page that is deleted

    const before = planned === undefined ? file?.source : planned

    if ( !file || typeof before !== 'string' )
      return

    const after = writeFileLinks( file.path, before, collection, write )

    if ( after === before )
      return

    plan.files.set( file.path, after )

    for ( const { base, field, value } of findFieldChanges({ id, after, before, collection: name }, collection )) {
      const change = { id, base, field, value, collection: name }
      plan.links.push({ value, previous: base, change: { ...change, updatedAt: 0, editorName: '', request: { id, field, updatedAt: 0, collection: name } } })
    }

  }))

}

/** Gives the files of a page their new names, with everything else that is published on it now. */

export async function planMove( plan: Plan, app: GitHubApp, head: Head, move: Move ) {

  const { change, target, isDone } = move
  const { to }                     = change.value as MovedAddress

  const targets = getPageLanguages( target )

  const files = await Promise.all( getPageLanguages( isDone ? target : change ).map( async ( reference, index ) => {

    const file   = await findFile( app, head, reference, getEditableCollection( reference.collection ))
    const source = file && ( plan.files.get( file.path ) ?? file.source )
    const path   = file && posix.join( posix.dirname( file.path ), posix.basename( targets[index]!.id ))

    return { path, file, source, collection: reference.collection, isTaken: !isDone && path !== undefined && await readRepositoryFile( app, path, head.commit ) !== undefined }

  }))

  const [ main ] = files

  if ( typeof main?.source !== 'string' ) {

    plan.issues.push( createIssue( change, 'Someone else moved or deleted this page. Undo the change to publish the rest.' ))
    return

  }

  if ( files.some( item => item.isTaken )) {

    plan.issues.push( createIssue( change, 'Another page has this address by now. Choose another one to publish it.' ))
    return

  }

  const noted = isDone ? main.source : noteOldAddress( change.id, main.source, to )

  if ( noted === undefined ) {

    plan.issues.push( createIssue( change, UNSAFE_FILE ))
    return

  }

  const sources: Record<string, string> = {}

  for ( const { path, file, source, collection } of files ) {

    if ( typeof source !== 'string' )
      continue

    sources[collection] = collection === change.collection ? noted : source

    if ( isDone )
      continue

    // A translation that starts with this publication has no file to remove

    if ( file!.source === undefined )
      plan.files.delete( file!.path )
    else
      plan.files.set( file!.path, null )

    plan.files.set( path!, sources[collection] )

  }

  plan.moves.push({ ...move, sources })
  plan.results.push({ change, value: change.value, previous: null })

}

// ---- [ FINISHING ]

/** Shows a page at its new address until a build does, and takes along what is still a draft. */

export function storeMove({ change, target, sources }: PlannedMove, version: string ) {

  const { drafts, published } = getStore()

  const { id, collection, updatedAt } = change
  const { [collection]: source, ...translations } = sources

  drafts.remove({ id, field: PAGE_FIELD, updatedAt, collection })

  const targets = getPageLanguages( target )

  for ( const [ index, page ] of getPageLanguages( change ).entries()) {

    const next = targets[index]!

    drafts.remove({ id: next.id, collection: next.collection })
    drafts.move( page, next.id )
    published.remove({ id: page.id, collection: page.collection })
    published.remove({ id: next.id, collection: page.collection })

  }

  const page = { field: PAGE_FIELD, version, collection, superseded: [] }

  published.add({ ...page, id, value: { action: 'delete' } satisfies DeletedPage })
  published.add({ ...page, id: target.id, value: { action: 'create', source: source!, sources: translations } satisfies CreatedPage })

}

/** Changes the links in what is still a draft, so publishing it later doesn't bring back the old ones. */

export function writeDraftLinks( changes: Change[] ) {

  const write = createMoveWriter( changes )

  for ( const draft of changes.length ? getDrafts() : [] ) {

    const next = { ...draft, value: writeDraft( draft, write ), kept: writeKept( draft, draft.kept, write ) }

    if ( JSON.stringify([ next.value, next.kept ]) !== JSON.stringify([ draft.value, draft.kept ]))
      getStore().drafts.save( next )

  }

}

/** What a person wrote can come back, so its links change too. */

function writeKept( draft: Draft, kept: KeptDraft | undefined, write: LinkWriter ): KeptDraft | undefined {

  return kept && { ...kept, value: writeDraft({ ...draft, value: kept.value }, write ), kept: writeKept( draft, kept.kept, write ) }

}

function writeDraft({ id, field, value, collection }: Draft, write: LinkWriter ) {

  if ( field === 'body' )
    return typeof value === 'string' ? writeTextLinks( value, write ) : value

  if ( field === PAGE_FIELD ) {
    const page = value as CreatedPage | DeletedPage | MovedAddress
    return page.action === 'create' ? { ...page, source: writeFileLinks( id, page.source, getEditableCollection( collection ), write ) } : page
  }

  // Deleted pictures and files have no fields

  return field.startsWith( '$' ) ? value : writeValueLinks( value, findDefinition( getFieldDefinitions( getEditableCollection( collection ).schema ), field ), write )

}
