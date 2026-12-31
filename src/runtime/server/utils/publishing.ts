import { getStore } from './store'
import { checkList, addItemIds } from './lists'
import { readStored, TEXT_FIELD, readPublishedValues } from './published'
import { findDraft, getDrafts } from './drafts'
import { createError } from 'h3'
import { clearCaches } from './cache'
import { findFile } from './repository-files'
import { getSlug } from './page-ids'
import { writeFileLinks } from './page-links'
import { findLinkingPages } from './linking-pages'
import { posix } from 'node:path'
import { openFile } from './pages'
import { isSamePage } from './page-files'
import { isMove, PAGE_FIELD, getPageState, getPageLanguages } from './page-state'
import { hasText } from './markdown'
import { findText } from './page-text'
import { UNSAFE_FILE, createIssue } from './issues'
import { cleanName, cleanMessage, CONTENT_PREFIX } from './commit-message'
import { isDeepStrictEqual } from 'node:util'
import { isFileName, getUploadWord } from '../../shared/files'
import { getUploadFile, getUploadPath, findNewUploads } from './uploads'
import { isUploadUsed } from './image-changes'
import { IMAGES, IMAGE_FIELD, isImageNamed } from './image-state'
import { findBuiltDocument } from './document'
import { isAsSeen, validateValue } from './changes'
import { readYaml } from './yaml'
import { writeStored } from './sources'
import { getFieldKind, getFieldDefinitions } from './definitions'
import { findFieldSchema } from './schema'
import { isMarkdown, mergeDraft } from './draft-texts'
import { getPath, translateId, getMainCollection, getEditableCollection } from './collections'

import {
  planMove,
  findMoves,
  findPlace,
  planLinks,
  storeMove,
  writeDraftLinks,
  createMoveWriter
} from './publishing-moves'

import {
  getHead,
  addBlob,
  BranchMoved,
  commitFiles,
  getGitHubApp,
  hasRepositoryFile
} from './github'

import type { Editor } from './session'
import type { Change } from './issues'
import type { H3Event } from 'h3'
import type { ContentFile } from './pages'
import type { Head, FileChange, GitHubApp } from './github'
import type { LinkWriter } from './page-links'
import type { PlannedMove } from './publishing-moves'
import type { PageChange, CreatedPage, DeletedPage, MovedAddress } from './page-state'

import type {
  FieldValue,
  DocumentRef,
  PublishIssue,
  PublishRequest,
  EditableCollection
} from '../../types'

const ATTEMPTS = 3

/** While publishing, drafts that others change don't matter: only what was published is removed, never a newer version. */

const DRAFTS_AGE = 10_000

/** Ids of the images and files that were sent ahead, by name. */

type SentUploads = Map<string, Promise<string>>

/** What will be on the site, and what was in the file before. */

interface Result {
  value:    unknown
  change:   Change
  previous: unknown
}

export interface Plan {
  /** What becomes of each path. */
  files:   Map<string, FileChange>
  /** Names of the images and files that appear on the site for the first time. */
  uploads: string[]
  issues:  PublishIssue[]
  results: Result[]
  /** Fields with a link to a page that moves. */
  links:   Result[]
  /** Pages that go to another address. */
  moves:   PlannedMove[]
}

// One publication at a time. Two at once would only get in each other's way.

let lastPublication: Promise<unknown> = Promise.resolve()

/**
 * Publishes drafts together, or none of them.
 *
 * @param message What the editor says about them, for the history
 * @returns how many were published
 */

export function publishDrafts( event: H3Event, editor: Editor, requests: PublishRequest[], message: string ) {

  const publication = lastPublication.then(() => publish( event, editor, requests, message ))

  lastPublication = publication.catch(() => undefined )

  return publication

}

async function publish( event: H3Event, editor: Editor, requests: PublishRequest[], message: string ) {

  const app = getGitHubApp( event )

  if ( !app )
    throw createError({ statusCode: 400, message: 'Publishing isn\'t set up for this site yet.' })

  // Others may have changed a draft since the last look at them, and the site as well

  const store      = getStore()
  const [ newest ] = await Promise.all([ getHead( app ), store.refresh() ])
  const conflicts  = await store.save()

  if ( conflicts.length )
    throw createError({ statusCode: 409, message: 'The drafts changed since you opened this list. Check them and publish again.' })

  const changes = findChanges( requests )

  assertWholePages( changes )

  const invalid = [ ...changes.flatMap( checkDraft ), ...await checkImages( event, changes ) ]

  if ( invalid.length )
    throw createIssues( 422, 'Some changes can\'t be published yet.', invalid )

  // Asked for now, because after the commit there must be nothing left that can fail

  const linking   = await findLinkingPages( event, changes.filter( isMoving ).map( change => ({ to: ( change.value as MovedAddress ).to, path: getPath( change ) })))
  const documents = await findDocuments( event, changes, linking )

  // Large files take a while, so they are on their way while the pages are read

  const sent: SentUploads = new Map()

  for ( const name of findNewUploads( changes.map( change => change.value )))
    sendUpload( app, name, sent )

  for ( let attempt = 1; attempt <= ATTEMPTS; attempt++ ) {

    const head = attempt === 1 ? newest : await getHead( app )
    const plan = await createPlan( app, head, changes, documents, linking, sent )

    if ( plan.issues.length )
      throw createIssues( 409, 'Some changes need your attention.', plan.issues )

    try {

      // Nothing to write happens when an earlier attempt succeeded, but its answer got lost

      const version = plan.files.size ? await commitFiles( app, head, plan.files, describeCommit( changes, plan, editor, message )) : head.commit

      storeResults( plan, documents, version, editor )
      await Promise.all([ clearCaches(), store.save({ maxAge: DRAFTS_AGE }) ])

      return plan.results.length

    }
    catch ( error ) {

      if ( !( error instanceof BranchMoved ))
        throw error

    }

  }

  throw createError({ statusCode: 503, message: 'The site is being changed by others right now. Try again in a moment.' })

}

// ---- [ CHECKING ]

/** Finds the drafts, and refuses when one is no longer what the editor saw. */

function findChanges( requests: PublishRequest[] ) {

  const drafts = getDrafts()

  return requests.map<Change>( request => {

    const draft = drafts.find( item => isSame( item, request ) && item.updatedAt === request.updatedAt )

    if ( !draft )
      throw createError({ statusCode: 409, message: 'The drafts changed since you opened this list. Check them and publish again.' })

    return { ...draft, request }

  })

}

/** Refuses to publish what is written on a new page without the page, or on a page that is deleted. */

function assertWholePages( changes: Change[] ) {

  for ( const change of changes.filter( item => item.field !== PAGE_FIELD && !isImage( item ))) {

    const { isDraft, isDeleted } = getPageState( change, true )
    const page                   = getPageLanguages( change )[0]!

    if ( isDeleted || ( isDraft && !changes.some( item => isSame( item, { ...page, field: PAGE_FIELD }))))
      throw createError({ statusCode: 409, message: 'The drafts changed since you opened this list. Check them and publish again.' })

  }

}

/** Checks a value again, as the schema may have changed since it was saved. */

function checkDraft( change: Change ): PublishIssue[] {

  // A text was checked when it was saved, and no schema says more about it. Deleted images have checks of their own.

  if ( change.field === TEXT_FIELD || isImage( change ))
    return []

  const collection = getEditableCollection( change.collection )

  if ( change.field === PAGE_FIELD )
    return collection.hasPages ? [] : [ createIssue( change, 'Pages can no longer be added or deleted here. Undo it to publish the rest.' ) ]

  const schema     = findFieldSchema( collection.schema, change.field )
  const kind       = getFieldKind( schema )

  if ( !schema || !kind )
    return [ createIssue( change, 'This can no longer be edited. Undo it to publish the rest.' ) ]

  const problem = kind === 'list'
    ? checkList( collection, change.field, change.value )
    : validateValue( schema, kind, change.value as FieldValue | null ).problem

  return problem ? [ createIssue( change, problem ) ] : []

}

/** Refuses to delete an image that is still shown, or that would be when only some of the drafts are published. */

async function checkImages( event: H3Event, changes: Change[] ) {

  const left = getDrafts().filter( draft => !changes.some( change => isSame( change, draft )))

  const issues = await Promise.all( changes.filter( isImage ).map( async change => {

    if ( left.some( draft => JSON.stringify( draft.base ).includes( change.id )))
      return createIssue( change, `The site still ${isFileName( change.id ) ? 'links to this file' : 'shows this picture'}. Publish the change that replaces it too, or undo this.` )

    return isImageNamed( change.id ) || await isUploadUsed( event, change.id ) ? createIssue( change, `This ${getUploadWord( change.id )} is used again. Undo this to publish the rest.` ) : []

  }))

  return issues.flat()

}

function createIssues( statusCode: number, message: string, issues: PublishIssue[] ) {

  return createError({ statusCode, message, data: { issues } })

}

// ---- [ PLANNING ]

/** Loads each changed document as it is in the running build. */

async function findDocuments( event: H3Event, changes: Change[], linking: DocumentRef[] ) {

  // A page that is deleted, or gets another address, needs nothing but its files

  const changed    = changes.filter( change => !isDeletion( change ) && !isMoving( change ) && !isImage( change ))
  const references = new Map([ ...linking, ...changed ].map( item => [ getKey( item ), { id: item.id, collection: item.collection } ]))

  const documents = await Promise.all([ ...references ].map( async ([ key, reference ]) =>
    [ key, { ...await findBuiltDocument( event, reference ), text: ( await findText( reference, true ))?.built } ] as const
  ))

  return new Map( documents )

}

/** Works out what every file should look like, starting from its newest version. */

async function createPlan( app: GitHubApp, head: Head, changes: Change[], documents: Awaited<ReturnType<typeof findDocuments>>, linking: DocumentRef[], sent: SentUploads ) {

  const plan: Plan = { files: new Map(), links: [], moves: [], issues: [], uploads: [], results: [] }

  const moves = await findMoves( app, head, changes.filter( isMoving ))

  await Promise.all([ ...documents ].map( async ([ key, { isInBuild } ]) => {

    const own = changes.filter( change => getKey( change ) === key && !isMoving( change ))

    // Only its links change

    if ( !own[0] )
      return

    const collection = getEditableCollection( own[0].collection )
    const file       = await findFile( app, head, findPlace( own[0], moves ), collection )
    const page       = own.find( change => change.field === PAGE_FIELD )

    if ( file && page ) {

      planNewPage( plan, file, page, own.filter( change => change !== page ), collection, createMoveWriter( moves.map( move => move.change )))
      return

    }

    if ( !file || ( file.source === undefined && isInBuild )) {

      plan.issues.push( ...own.map( change => createIssue( change, 'This page no longer exists. Undo the change to publish the rest.' )))
      return

    }

    const opened = openFile( file.path, file.source ?? '' )

    if ( !opened ) {

      plan.issues.push( ...own.map( change => createIssue( change, 'Pages like this one can\'t be published yet. Undo the change to publish the rest.' )))
      return

    }

    const change = own.find( item => item.field === TEXT_FIELD )
    const base   = change && opened.text !== undefined ? await findBaseText( app, head, change, opened.text ) : ''
    const source = planFile( plan, opened, own, base, collection )

    if ( source !== ( file.source ?? '' ))
      plan.files.set( file.path, source )

  }))

  await Promise.all( changes.filter( isDeletion ).map( change => planDeletion( plan, app, head, change )))

  // Every file has its content by now, so what is left are links and names

  await planLinks( plan, app, head, linking.filter( page => !changes.some( change => isCreation( change ) && getKey( change ) === getKey( page ))), moves )
  await Promise.all( moves.map( move => planMove( plan, app, head, move )))

  await Promise.all( changes.filter( isImage ).map( change => planImageDeletion( plan, app, head, change )))

  if ( !plan.issues.length )
    await addUploads( plan, app, head, sent )

  return plan

}

/**
 * Applies all drafts of one file to it.
 *
 * @param base The newest text of the page
 */

function planFile( plan: Plan, file: ContentFile, changes: Change[], base: string, collection: EditableCollection ) {

  let { fields } = file

  for ( const change of changes.filter( item => item.field !== TEXT_FIELD ))
    fields = planChange( plan, fields, change, collection )

  const change = changes.find( item => item.field === TEXT_FIELD )
  const text   = change && file.text !== undefined ? planText( plan, change, base, file.text ) : undefined

  return file.write( fields, text )

}

/** Puts a new page in its place, with everything written on it since. */

function planNewPage( plan: Plan, { path, source: existing }: { path: string, source?: string }, page: Change, changes: Change[], collection: EditableCollection, write: LinkWriter ) {

  const created = openFile( path, ( page.value as CreatedPage ).source )!
  const source  = writeFileLinks( path, planFile( plan, created, changes, created.text ?? '', collection ), collection, write )

  // The same file is there when an earlier attempt succeeded, but its answer got lost

  if ( existing !== undefined && existing !== source ) {

    plan.issues.push( createIssue( page, 'Another page has this address by now. Open yours and change its address to publish it.' ))
    return

  }

  plan.results.push({ change: page, previous: null, value: { source, action: 'create' } satisfies CreatedPage })

  if ( existing === undefined )
    plan.files.set( path, source )

}

/** Removes the files of a page in all languages, and asks when someone changed one of them meanwhile. */

async function planDeletion( plan: Plan, app: GitHubApp, head: Head, change: Change ) {

  const { choice, theirs } = change.request

  const { sources = {} } = change.value as DeletedPage

  const files = await Promise.all( getPageLanguages( change ).map( async reference => {
    const collection = getEditableCollection( reference.collection )
    return { ...reference, collection, file: await findFile( app, head, reference, collection ) }
  }))

  const existing = files.filter( item => item.file?.source !== undefined )
  const current  = Object.fromEntries( existing.map( item => [ item.collection.name, item.file!.source ]))

  // A translation that is gone already leaves nothing to decide

  const isUnchanged = existing.every( item => isSamePage( item.id, sources[item.collection.name], item.file!.source, item.collection ))
  const isDecided   = choice !== undefined && isDeepStrictEqual( theirs, current )

  if ( !isUnchanged && !isDecided ) {

    plan.issues.push( createIssue( change, 'Someone changed this page after it was deleted here. Choose which one counts.', current ))
    return

  }

  // Nothing stays of the draft when the page is kept

  if ( !isUnchanged && choice === 'theirs' ) {

    plan.results.push({ change, value: null, previous: null })
    return

  }

  plan.results.push({ change, value: { action: 'delete' } satisfies DeletedPage, previous: null })

  for ( const { file } of existing )
    plan.files.set( file!.path, null )

}

/** Removes the file of an image, unless a text keeps showing it because someone else's version was chosen. */

async function planImageDeletion( plan: Plan, app: GitHubApp, head: Head, change: Change ) {

  if ( JSON.stringify( plan.results.map( result => result.value )).includes( getUploadPath( change.id ))) {

    plan.issues.push( createIssue( change, `This ${getUploadWord( change.id )} is used again. Undo this to publish the rest.` ))
    return

  }

  const path = posix.join( app.folder, getUploadFile( change.id ))

  // A developer may have deleted it already

  if ( await hasRepositoryFile( app, path, head.commit ))
    plan.files.set( path, null )

  plan.results.push({ change, value: { action: 'delete' }, previous: null })

}

/** Puts uploaded images and files into the same commit as the content that shows them. */

async function addUploads( plan: Plan, app: GitHubApp, head: Head, sent: SentUploads ) {

  // When the content is there already, an earlier attempt succeeded, and its answer got lost

  const isRepeated = !plan.files.size

  await Promise.all( findNewUploads( plan.results.map( result => result.value )).map( async name => {

    const path = posix.join( app.folder, getUploadFile( name ))

    plan.uploads.push( name )

    // The same name always means the same content, so adding it again would change nothing

    if ( !isRepeated || !await hasRepositoryFile( app, path, head.commit ))
      plan.files.set( path, { sha: await sendUpload( app, name, sent ) })

  }))

}

/** Sends an image or a file to GitHub, where nothing leads to it until the commit. */

function sendUpload( app: GitHubApp, name: string, sent: SentUploads ) {

  const known = sent.get( name )

  if ( known )
    return known

  const sending = getStore().uploads.read( name ).then( data => addBlob( app, data! ))

  // Whoever needs it learns about a problem. Nobody does when there was another one before.

  sending.catch(() => undefined )
  sent.set( name, sending )

  return sending

}

/**
 * Combines the text of a page with its newest version, and notes what came of it.
 *
 * @param base The newest text. A new translation starts from the main language.
 * @param previous What the file of the page has now
 */

function planText( plan: Plan, change: Change, base: string, previous: string ) {

  const text = combine( plan, change, base )

  if ( text !== undefined )
    plan.results.push({ change, previous, value: text })

  return text

}

/** Keeps what others changed in a text meanwhile, and asks when it was the same part. */

function combine( plan: Plan, change: Change, current: string ) {

  const { choice, theirs } = change.request

  const isDecided       = choice !== undefined && theirs === current
  const { text, parts } = mergeDraft( change, current, isDecided ? choice : 'mine' )

  if ( parts && !isDecided ) {

    plan.issues.push({ ...createIssue( change, 'Someone else changed the same part. Choose which version of it to keep.', current ), parts })
    return undefined

  }

  if ( text === undefined )
    plan.issues.push( createIssue( change, UNSAFE_FILE ))

  return text

}

/** A page without a translation starts from the main language, as it is in the repository. */

async function findBaseText( app: GitHubApp, head: Head, reference: DocumentRef, own: string ) {

  const collection = getEditableCollection( reference.collection )
  const main       = getMainCollection( collection )
  const id         = main && translateId( reference.id, collection, main )

  if ( hasText( own ) || !id )
    return own

  const file = await findFile( app, head, { id, collection: main.name }, main )

  return file?.source === undefined ? own : openFile( file.path, file.source )?.text ?? own

}

/**
 * Applies one draft to the source of its file, and notes what came of it.
 *
 * @returns the new source, or the same one when nothing has to change
 */

function planChange( plan: Plan, source: string, change: Change, collection: EditableCollection ) {

  const { base, field, request } = change

  const parsed = readYaml( source )

  if ( !parsed ) {

    plan.issues.push( createIssue( change, UNSAFE_FILE ))
    return source

  }

  const content = addItemIds( parsed, collection )
  const schema  = findFieldSchema( collection.schema, field )!
  const current = readStored( content, field, collection )

  const canCombine = isMarkdown( change ) && [ base, change.value, current ].every( item => typeof item === 'string' )
  const value      = canCombine ? combine( plan, change, current as string ) : change.value

  if ( value === undefined )
    return source

  // A new translation starts from the list on the page, which the file doesn't have

  const isUnchanged = isDeepStrictEqual( current, base ) || ( !Array.isArray( value ) && isAsSeen( schema, current, base ))
  const isDecided   = canCombine || request.choice !== undefined && isDeepStrictEqual( request.theirs, current )

  if ( isDeepStrictEqual( current, value ) || ( isDecided && !canCombine && request.choice === 'theirs' )) {

    plan.results.push({ change, value: current, previous: current })
    return source

  }

  if ( !isUnchanged && !isDecided ) {

    plan.issues.push( createIssue( change, 'Someone else changed this too. Choose which version to keep.', current ))
    return source

  }

  const result = writeStored( source, content, field, value, collection )

  if ( result === undefined ) {

    plan.issues.push( createIssue( change, UNSAFE_FILE ))
    return source

  }

  plan.results.push({ value, change, previous: current })

  return result

}

// ---- [ FINISHING ]

/** Shows the published values right away, until a build contains them, and removes their drafts. */

function storeResults({ links, moves, results, uploads }: Plan, documents: Awaited<ReturnType<typeof findDocuments>>, version: string, editor: Editor ) {

  const pages    = results.filter( result => result.change.field === PAGE_FIELD )
  const deleted  = results.filter( result => isImage( result.change ))
  const newPages = pages.filter( result => ( result.value as PageChange | null )?.action === 'create' ).map( result => getKey( result.change ))

  const { drafts, published, publications, runTogether, uploads: stored } = getStore()

  runTogether(() => {

    for ( const { value, change } of pages.filter( result => !isMoving( result.change )))
      storePage( change, value as PageChange | null, version )

    for ( const { change } of deleted )
      storeImageDeletion( change, version )

    for ( const { value, change, previous } of [ ...results.filter( result => !pages.includes( result ) && !deleted.includes( result )), ...links ]) {

      const { id, field, updatedAt } = change

      const collection  = getEditableCollection( change.collection )
      const { text, content } = documents.get( getKey( change ))!

      // A new page is stored as a whole, with these values in it

      const isStored    = newPages.includes( getKey( change ))
      const built       = isStored ? value : field === TEXT_FIELD ? text ?? null : readStored( content, field, collection )
      const earlier     = readPublishedValues( change ).find( item => item.field === field )

      // Builds with any of these were made before this publication

      const superseded = [ built, previous, change.base, ...earlier ? [ earlier.value, ...earlier.superseded ] : [] ]
        .filter(( old, index, all ) => !isDeepStrictEqual( old, value ) && all.findIndex( item => isDeepStrictEqual( item, old )) === index )

      published.remove({ id, field, collection: change.collection })

      if ( !isDeepStrictEqual( built, value ))
        published.add({ id, field, value, version, superseded, collection: change.collection })

      // Someone may have gone on editing in the meantime. Their draft now starts from what was published.

      drafts.remove({ id, field, updatedAt, collection: change.collection })

      const newer = findDraft( change )

      if ( !newer )
        continue

      // A text can also hold what others changed, which their draft must not take back

      const isText = isMarkdown( change ) && [ value, change.value, newer.value ].every( item => typeof item === 'string' )
      const next   = isText ? mergeDraft({ base: change.value, value: newer.value }, value as string ).text ?? newer.value : newer.value

      // What was kept under it may be on the site now

      const { kept } = newer

      drafts.save({ ...newer, base: value, value: next, kept: kept && isDeepStrictEqual( kept.value, change.value ) ? kept.kept : kept })

    }

    // Whatever is known about a page follows it to its new address

    for ( const move of moves )
      storeMove( move, version )

    writeDraftLinks( moves.map( move => move.change ))

    // From now on, visitors may see them

    for ( const name of uploads ) {
      stored.publish( name, version )
      published.remove({ id: name, collection: IMAGES })
    }

    const changes = results.map(({ change }) => ({ id: change.id, field: change.field, collection: change.collection }))

    publications.add({ changes, version, editorName: editor.name, editorEmail: editor.email, publishedAt: Date.now() })

  })

}

/** Shows a new page to visitors, or hides a deleted one, until a build does. */

function storePage( change: Change, value: PageChange | null, version: string ) {

  const { drafts, published } = getStore()

  // Whatever is known about a deleted page has no use any more

  const isDeleted = value?.action === 'delete'

  for ( const { id, collection } of isDeleted ? getPageLanguages( change ) : [] ) {
    drafts.remove({ id, collection })
    published.remove({ id, collection })
  }

  const page = { id: change.id, field: PAGE_FIELD, collection: change.collection }

  drafts.remove({ ...page, updatedAt: change.updatedAt })

  if ( !value )
    return

  // A new page can have the address of one that was deleted before the last build

  published.remove( page )
  published.add({ ...page, value, version, superseded: [] })

}

/** Forgets an image, and remembers that it is gone until a build without its file runs. */

function storeImageDeletion({ id, updatedAt }: Change, version: string ) {

  const { drafts, uploads, published } = getStore()

  uploads.remove( id )
  drafts.remove({ id, updatedAt, collection: IMAGES })
  published.remove({ id, collection: IMAGES })
  published.add({ id, field: IMAGE_FIELD, value: { action: 'delete' }, version, collection: IMAGES, superseded: [] })

}

/** Puts the editor's own words first, then lists the changes for developers who read the history. */

function describeCommit( changes: Change[], { links }: Plan, editor: Editor, message: string ) {

  const pages = changes.filter( change => change.field === PAGE_FIELD )
  const added = pages.filter( isCreation ).map( getKey )

  // The values of a new page are a part of it

  const names = changes.filter( change => pages.includes( change ) || !added.includes( getKey( change ))).map( change => {

    if ( isMove( change.value ))
      return `Change address from ${getSlug( change.id )} to ${change.value.to} (${change.id})`

    if ( pages.includes( change ))
      return `${isDeletion( change ) ? 'Delete' : 'Add'} page (${change.id})`

    if ( isImage( change ))
      return `Delete ${getUploadWord( change.id )} (${change.id})`

    if ( change.field === TEXT_FIELD )
      return `text (${change.id})`

    const definitions = getFieldDefinitions( getEditableCollection( change.collection ).schema )
    return `${definitions.find( item => item.field === change.field )?.label ?? change.field} (${change.id})`
  })

  const linking = [ ...new Set( links.map( link => link.change.id )) ].map( id => `Update links (${id})` )

  return `${CONTENT_PREFIX}${cleanMessage( message )}\n\n${[ ...names, ...linking ].map( name => `- ${name}` ).join( '\n' )}\n\nPublished by ${cleanName( editor.name )}`

}

function getKey({ id, collection }: DocumentRef ) {

  return `${collection} ${id}`

}

function isDeletion({ field, value }: Change ) {

  return field === PAGE_FIELD && ( value as PageChange ).action === 'delete'

}

function isCreation({ field, value }: Change ) {

  return field === PAGE_FIELD && ( value as PageChange ).action === 'create'

}

function isMoving({ field, value }: Change ) {

  return field === PAGE_FIELD && isMove( value )

}

/** The only change of an image as a whole is its deletion. */

function isImage({ collection }: DocumentRef ) {

  return collection === IMAGES

}

function isSame( a: DocumentRef & { field: string }, b: DocumentRef & { field: string }) {

  return a.field === b.field && getKey( a ) === getKey( b )

}
