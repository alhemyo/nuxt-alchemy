import { seal, open, hideName, sealBytes, openBytes } from './seal'
import { AsyncLocalStorage } from 'node:async_hooks'
import { isDeepStrictEqual } from 'node:util'
import { isMarkdown, mergeDraft } from './draft-texts'
import { NOTHING_UNSENT } from '../../shared/unsent'
import { getSettings } from './settings'
import { createError } from 'h3'

import {
  addBlob,
  listRefs,
  saveRef,
  readBlob,
  BranchMoved,
  isOwnCommit,
  getGitHubApp,
  containsCommit,
  readRepositoryFile
} from './github'

import { addChanges, tidyBundle, mergeBundles } from './bundles'
import { getRecordKey, readRecordKey, createRecordStore } from './records'

import type { Bundle, Settle } from './bundles'
import type { GitHubApp } from './github'
import type { FiledUpload, Records, RecordChange, StoredRecord } from './records'
import type { Store, SaveOptions, StoredPreview, StoredConnection, StoredPublication, StoredSession, StoredValue } from './store'

/** Hidden refs start with this. Each editor has one, under a name that says nothing about them. */

const FOLDER = 'alchemy'
const FILE   = 'drafts'

const ATTEMPTS = 3

/** Who published something is known for this long. After that, the commit still has their name. */

const PUBLICATION_LIFETIME = 1000 * 60 * 60 * 24 * 180

/** Pictures that are published but not built are asked for by every visitor. */

const MAX_FILES = 20

/** What GitHub had when it was last asked. All requests of this server share it. */

interface Copy {
  etag:      string
  stored:    ReadonlyMap<string, StoredRecord>
  bundles:   Map<string, SavedBundle>
  checkedAt: number
}

interface SavedBundle {
  bundle:  Bundle
  /** The commit that holds it. */
  version: string
}

/** What one request works with. */

export interface RequestState {
  /** Whose changes these are. Missing for visitors, who change nothing. */
  email?:  string
  /** Why GitHub couldn't be asked. */
  failure?: unknown
  records:  Records
  store:    Store
}

const requests = new AsyncLocalStorage<RequestState>()

let copy: Copy | undefined
let loading: Promise<Copy> | undefined

// ---- [ REQUESTS ]

/** Finds the store of the request that is being answered. */

export function getGitHubStore() {

  return ( requests.getStore() ?? createState()).store

}

export function getRequestState() {

  return requests.getStore()

}

/** Runs everything a request does with a store of its own. */

export function runWithState<T>( state: RequestState, work: () => T ) {

  return requests.run( state, work )

}

export function createState(): RequestState {

  let stored: ReadonlyMap<string, StoredRecord> | undefined

  const records: Records = {

    files:     new Map(),
    changes:   new Map(),
    isChanged: false,

    // Without an answer from GitHub, nothing may look as if it were empty

    get stored() {

      if ( stored )
        return stored

      throw state.failure ?? createUnavailable()

    },

    set stored( value ) {

      stored = value

    }

  }

  const state: RequestState = { records, store: createStore() }

  return state

  function createStore(): Store {

    return {

      ...createRecordStore( records, readFile ),

      save:    options => save( state, options ),
      refresh: maxAge => refresh( state, maxAge ),

      memory: {
        read:  key => open( key, 'undo' ),
        write: value => seal( value, 'undo' )
      },

      // The cookie is the session. It ends when it is deleted, or when its time is up.

      sessions: {

        find( token ) {

          const session = getGitHubApp() && open<StoredSession>( token, 'session' )

          return session && session.expiresAt > Date.now() ? session : undefined

        },

        start:  session => seal( session, 'session' ),
        remove: () => {}

      }

    }

  }

}

/**
 * Gives a request what is on GitHub.
 *
 * @param maxAge How old it may be, in milliseconds
 */

export async function refresh( state: RequestState, maxAge = 0 ) {

  try {

    state.records.stored = ( await load( maxAge )).stored

  }
  catch ( error ) {

    state.failure = createUnavailable()
    throw reportFailure( error )

  }

}

/** Nobody should wait long for a page because GitHub is slow. */

const PATIENCE = 3000

/**
 * Gives a visitor what is known already, and looks for news without making them wait.
 *
 * @param isPaused Whether the host stops everything after an answer, so the news has to come first
 */

export async function refreshLater( state: RequestState, maxAge: number, isPaused: boolean ) {

  // Nothing is known after a start. When GitHub takes too long, the page shows what the build has.

  if ( !copy ) {

    const loaded = refresh( state, maxAge )

    loaded.catch(() => undefined )

    return Promise.race([ loaded, waitFor( PATIENCE ).then(() => { state.failure ??= createUnavailable() }) ])

  }

  if ( Date.now() - copy.checkedAt > maxAge ) {

    const loaded = load( maxAge ).catch( reportFailure )

    if ( isPaused )
      await Promise.race([ loaded, waitFor( PATIENCE ) ])

  }

  state.records.stored = copy.stored

}

function waitFor( time: number ) {

  return new Promise<void>( done => setTimeout( done, time ))

}

// ---- [ UNSENT CHANGES ]

/**
 * Puts changes that wait in the editor's browser on top.
 *
 * @returns false when they can't be read, such as after the site got another key
 */

export function addUnsent({ email, records }: RequestState, unsent: string ) {

  if ( unsent === NOTHING_UNSENT )
    return true

  const changes = open<[ string, RecordChange ][]>( unsent.slice( unsent.indexOf( '.' ) + 1 ), `unsent ${email}` )

  if ( !changes )
    return false

  records.changes = new Map( changes )

  return true

}

export function sealUnsent({ email, records }: RequestState ) {

  return records.changes.size ? `${records.changes.size}.${seal([ ...records.changes ], `unsent ${email}` )}` : NOTHING_UNSENT

}

// ---- [ LOADING ]

/** Bundles this server saved, and when. A load that started before doesn't know them. */

const savedBundles = new Map<string, SavedBundle & { savedAt: number }>()

// Someone who can't reach GitHub shouldn't wait for it on every page

const RETRY = 10_000

let lastFailure = { at: 0, error: undefined as unknown }

function load( maxAge: number ): Promise<Copy> {

  if ( copy && Date.now() - copy.checkedAt < maxAge )
    return Promise.resolve( copy )

  if ( maxAge && Date.now() - lastFailure.at < Math.min( maxAge, RETRY ))
    return Promise.reject( lastFailure.error )

  if ( maxAge && loading )
    return loading

  // One that started earlier can miss what was saved since, so this doesn't wait for it

  const current = loadNow().finally(() => {
    if ( loading === current )
      loading = undefined
  })

  loading = current

  return current

}

async function loadNow() {

  try {

    const loaded = await loadCopy()

    // Another load can overtake this one, and then knows more

    if ( !copy || loaded.checkedAt >= copy.checkedAt )
      copy = addSaved( loaded )

    return copy

  }
  catch ( error ) {

    lastFailure = { at: Date.now(), error }
    throw error

  }

}

async function loadCopy(): Promise<Copy> {

  const app       = requireApp()
  const known     = copy
  const checkedAt = Date.now()
  const list      = await listRefs( app, FOLDER, known?.etag )

  if ( !list )
    return { ...known!, checkedAt }

  // Only what changed since is loaded

  const bundles = await Promise.all( list.refs.map( async ({ name, version }) => {
    const same = known?.bundles.get( name )
    return [ name, same?.version === version ? same : { version, bundle: await readBundle( app, version ) } ] as const
  }))

  await checkVersions( app, bundles.map(([ , item ]) => item.bundle ))

  return createCopy( new Map( bundles ), list.etag, checkedAt )

}

/** Puts back what this server saved while the copy was loading. */

function addSaved( loaded: Copy ) {

  const missing = [ ...savedBundles ].filter(([ name, { version, savedAt } ]) => savedAt >= loaded.checkedAt && loaded.bundles.get( name )?.version !== version )

  // Without its etag, the next load asks for everything, as another server may have saved after this one

  return missing.length ? createCopy( new Map([ ...loaded.bundles, ...missing ]), '', loaded.checkedAt ) : loaded

}

async function readBundle( app: GitHubApp, version: string ): Promise<Bundle> {

  const file   = await readRepositoryFile( app, FILE, version )
  const bundle = open<Bundle>( file ?? '', 'state' )

  if ( !bundle )
    console.error( '[alchemy] Drafts on GitHub can\'t be read. They were saved with another key.' )

  return bundle ?? { done: [], entries: [] }

}

function createCopy( bundles: Copy['bundles'], etag: string, checkedAt: number ): Copy {

  const stored = mergeBundles([ ...bundles.values() ].map( item => item.bundle ))

  // What the running build has itself needs nothing here

  for ( const [ key, { value } ] of stored ) {
    if ( isBuilt( key, value ))
      stored.delete( key )
  }

  return { etag, stored, bundles, checkedAt }

}

/** Commits by whether the running build has them. Neither ever changes. */

const builtVersions = new Map<string, boolean>()

async function checkVersions( app: GitHubApp, bundles: Bundle[] ) {

  const versions = new Set([ ...mergeBundles( bundles ) ].map(([ key, { value } ]) => getVersion( key, value )))

  await Promise.all([ ...versions ].map( version => checkVersion( app, version )))

}

async function checkVersion( app: GitHubApp, version: string ) {

  const { commit, commits = []} = getSettings()

  const build = String( commit ?? '' )

  if ( !version || !build || isOwnCommit( version ) || builtVersions.has( version ))
    return

  try {

    // The build often knows this itself, which saves the first visitor from waiting for another answer

    builtVersions.set( version, version === build || commits.includes( version ) || await containsCommit( app, build, version ))

  }
  catch {

    // Until GitHub answers, the site keeps showing what was published

  }

}

function isBuilt( key: string, value: string ) {

  return builtVersions.get( getVersion( key, value )) === true

}

function getVersion( key: string, value: string ) {

  return [ 'uploads', 'published' ].includes( readRecordKey( key )[0] ) ? ( JSON.parse( value ) as StoredValue ).version : ''

}

// ---- [ FILES ]

const files = new Map<string, Uint8Array>()

async function readFile({ blob }: FiledUpload ) {

  const known = blob && files.get( blob )

  if ( !blob || known )
    return known || undefined

  const sealed = await readBlob( requireApp(), blob )
  const data   = sealed && openBytes( sealed, 'file' )

  if ( data )
    rememberFile( blob, data )

  return data

}

function rememberFile( blob: string, data: Uint8Array ) {

  files.set( blob, data )

  if ( files.size > MAX_FILES )
    files.delete( files.keys().next().value! )

}

// ---- [ SAVING ]

/** Saves that are under way. */

const saving = new Set<{ name: string, keys: string[], done: Promise<unknown> }>()

/**
 * Sends the changes of a request to GitHub, together with those that waited in the browser.
 *
 * @returns drafts that someone else changed too. They keep waiting until the editor chose.
 */

function save( state: RequestState, options: SaveOptions = {}) {

  // Editors save at the same time, each in their own place. When two changed the same, the second has to see
  // what the first saved, or nobody would be asked which version stays.

  const name    = options.email ?? state.email ?? ''
  const keys    = [ ...state.records.changes.keys() ]
  const earlier = [ ...saving ].filter( item => item.name === name || item.keys.some( key => state.records.changes.has( key )))

  const work  = Promise.all( earlier.map( item => item.done )).then(() => saveChanges( state, options ))
  const entry = { name, keys, done: work.catch(() => undefined ) }

  saving.add( entry )
  entry.done.finally(() => saving.delete( entry ))

  return work

}

async function saveChanges( state: RequestState, { email = state.email, maxAge = 0, choices = []}: SaveOptions ) {

  const { records } = state

  if ( !records.changes.size )
    return []

  if ( !email )
    throw createUnavailable()

  try {

    const app  = requireApp()
    const name = hideName( email )

    await addFiles( app, records )

    for ( let attempt = 1; attempt <= ATTEMPTS; attempt++ ) {

      // A second attempt is there because something was missing

      const current = await load( attempt === 1 ? maxAge : 0 )
      const known   = current.bundles.get( name )
      const own     = known?.bundle ?? { done: [], entries: [] }
      const others  = [ ...current.bundles ].filter(([ key ]) => key !== name ).map(([ , item ]) => item.bundle )
      const changes = settleChoices( records.changes, current.stored, choices )

      const { bundle, waiting, conflicts } = addChanges( own, others, changes, settle )

      if ( !isDeepStrictEqual( bundle, own )) {

        const tidied = tidyBundle( bundle, others, isUseless )

        try {

          const version = await saveRef( app, `${FOLDER}/${name}`, describeFiles( tidied ), known?.version )
          const saved   = { version, bundle: tidied }

          // Someone else may have saved meanwhile, so this goes on top of the newest copy

          savedBundles.set( name, { ...saved, savedAt: Date.now() })
          copy = createCopy( new Map( copy!.bundles ).set( name, saved ), '', copy!.checkedAt )

        }
        catch ( error ) {

          // The same editor saved somewhere else just now

          if ( error instanceof BranchMoved )
            continue

          throw error

        }

      }

      records.files     = new Map()
      records.stored    = copy!.stored
      records.changes   = waiting
      records.isChanged = false

      return conflicts

    }

  }
  catch ( error ) {

    throw reportFailure( error )

  }

  throw createUnavailable()

}

/** Files go ahead, on their own. Nothing leads to them until the changes are saved too. */

async function addFiles( app: GitHubApp, records: Records ) {

  await Promise.all([ ...records.files.values() ].map( async ({ name, data }) => {

    const key    = getRecordKey( 'uploads', name )
    const change = records.changes.get( key )

    if ( !change?.value )
      return

    const blob = await addBlob( app, sealBytes( data, 'file' ))

    rememberFile( blob, data )
    records.changes.set( key, { ...change, value: JSON.stringify({ ...JSON.parse( change.value ) as FiledUpload, blob }) })

  }))

}

/** GitHub deletes what no version has, so the files of all uploads are in there too. */

function describeFiles( bundle: Bundle ) {

  const blobs = bundle.entries.flatMap(({ key, value }) => {
    const blob = value && readRecordKey( key )[0] === 'uploads' ? ( JSON.parse( value ) as FiledUpload ).blob : undefined
    return blob ? [[ `files/${blob}`, { sha: blob } ] as const ] : []
  })

  return { [FILE]: { content: seal( bundle, 'state' ) }, ...Object.fromEntries( blobs ) }

}

/** Carries out what the editor chose, as long as the other version is still the one they saw. */

function settleChoices( changes: Map<string, RecordChange>, stored: ReadonlyMap<string, StoredRecord>, choices: NonNullable<SaveOptions['choices']> ) {

  const result = new Map( changes )

  for ( const { id, field, choice, theirs, collection } of choices ) {

    const key     = getRecordKey( 'drafts', collection, id, field )
    const change  = changes.get( key )
    const current = stored.get( key )

    if ( !choice || !change || !current || !isDeepStrictEqual(( JSON.parse( current.value ) as StoredValue ).value, theirs ))
      continue

    if ( choice === 'mine' )
      result.set( key, { ...change, seen: current.at })
    else
      result.delete( key )

  }

  return result

}

/** Two texts can often be combined. Anything else only when both say the same. */

const settle: Settle = ( mine, theirs ) => {

  if ( isDeepStrictEqual( mine.value, theirs.value ))
    return mine.value

  if ( !isMarkdown( mine ) || mine.base !== theirs.base || ![ mine.value, theirs.value ].every( item => typeof item === 'string' ))
    return undefined

  const { text, parts } = mergeDraft( mine, theirs.value as string )

  return parts ? undefined : text

}

function isUseless( key: string, value: string ) {

  const [ table ] = readRecordKey( key )

  if ( table === 'previews' || table === 'connections' )
    return ( JSON.parse( value ) as StoredPreview | StoredConnection ).expiresAt < Date.now()

  if ( table === 'publications' )
    return ( JSON.parse( value ) as StoredPublication ).publishedAt < Date.now() - PUBLICATION_LIFETIME

  return isBuilt( key, value )

}

// ---- [ PROBLEMS ]

function requireApp() {

  const app = getGitHubApp()

  if ( !app )
    throw createError({ statusCode: 500, message: 'Drafts on GitHub need a GitHub App. Ask a developer.' })

  return app

}

function createUnavailable() {

  return createError({ statusCode: 502, message: 'GitHub doesn\'t answer right now. Try again in a moment.' })

}

/** The reason is in the server's log already, or belongs there. Editors only have to know what to do. */

function reportFailure( error: unknown ) {

  const { message, statusCode } = error as { message: string, statusCode?: number }

  if ( !statusCode )
    console.error( `[alchemy] Could not reach the drafts: ${message}` )

  return createUnavailable()

}
