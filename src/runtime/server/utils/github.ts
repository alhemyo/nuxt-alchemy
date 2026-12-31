import { createError } from 'h3'
import { getSettings } from './settings'
import { signAppProof } from './app-proof'

import type { H3Event } from 'h3'

const VERSION = '2026-03-10'
const TIMEOUT = 15_000

/** A large file takes longer to send. */

const UPLOAD_TIMEOUT = 90_000

export interface GitHubApp {
  appId:         string
  branch:        string
  /** Where the project is in its repository. Empty for the top folder. */
  folder:        string
  apiUrl:        string
  /** Lets people sign in with GitHub. Publishing works without it. */
  clientId?:     string
  privateKey:    string
  repository:    string
  clientSecret?: string
}

export interface Head {
  tree:   string
  commit: string
}

/** The new text of a file, or the id of a blob that was sent ahead. Null deletes the file. */

export type FileChange = string | { sha: string } | null

/** Someone else published or pushed at the same moment, so the work has to start from their version. */

export class BranchMoved extends Error {}

/**
 * Collects what publishing needs.
 *
 * @returns undefined when the site isn't set up for it
 */

export function getGitHubApp( event?: H3Event ): GitHubApp | undefined {

  const { github } = getSettings( event )

  // Every page asks for this, so settings that are missing must not break the site. A development server
  // that started before an update doesn't have them yet.

  if ( !github?.appId || !github.privateKey || !/^[\w.-]+\/[\w.-]+$/.test( github.repository ))
    return undefined

  // Many hosts can only hold a key on one line. An id of digits arrives as a number.

  return { ...github, appId: String( github.appId ), privateKey: github.privateKey.replaceAll( '\\n', '\n' ) }

}

// ---- [ CONTENT ]

/** Finds the newest version of the branch. */

export async function getHead( app: GitHubApp ): Promise<Head> {

  const { commit } = await callRepository<{ commit: { sha: string, commit: { tree: { sha: string } } } }>( app, `branches/${encodePath( app.branch )}` )

  return { commit: commit.sha, tree: commit.commit.tree.sha }

}

/**
 * Reads a file as it is in one commit.
 *
 * @returns undefined when it doesn't exist
 */

export async function readRepositoryFile( app: GitHubApp, path: string, commit: string ) {

  const data = await readRepositoryBytes( app, path, commit )

  // Keeps every byte, and refuses a file that isn't text

  return data && new TextDecoder( 'utf-8', { fatal: true, ignoreBOM: true }).decode( data )

}

/** Reads a file of any kind. Without one, there is nothing. */

export async function readRepositoryBytes( app: GitHubApp, path: string, commit: string ) {

  const response = await requestRepository( app, `contents/${encodePath( path )}?ref=${commit}`, { headers: { accept: 'application/vnd.github.raw+json' } })

  if ( response.status === 404 )
    return undefined

  await assertSuccess( response )

  return new Uint8Array( await response.arrayBuffer())

}

/** Tells whether a file exists in one commit, without loading it. */

export async function hasRepositoryFile( app: GitHubApp, path: string, commit: string ) {

  const response = await requestRepository( app, `contents/${encodePath( path )}?ref=${commit}`, { method: 'HEAD' })

  if ( response.status !== 404 )
    await assertSuccess( response )

  return response.ok

}

/**
 * Adds one commit with several files to the branch, or nothing at all.
 *
 * @param files What becomes of each path
 * @returns the id of the commit
 * @throws {BranchMoved} when the branch is no longer at the given version
 */

export async function commitFiles( app: GitHubApp, head: Head, files: Map<string, FileChange>, message: string ) {

  const tree = await callRepository<{ sha: string }>( app, 'git/trees', {
    method: 'POST',
    body:   JSON.stringify({
      tree:      [ ...files ].map(([ path, change ]) => createEntry( path, change )),
      base_tree: head.tree
    })
  })

  // Without an author, the commit belongs to the app

  const commit = await callRepository<{ sha: string }>( app, 'git/commits', {
    method: 'POST',
    body:   JSON.stringify({ message, tree: tree.sha, parents: [ head.commit ] })
  })

  // Nothing is visible until the branch points to the commit. It refuses when that would drop another one.

  const response = await requestRepository( app, `git/refs/heads/${encodePath( app.branch )}`, {
    method: 'PATCH',
    body:   JSON.stringify({ sha: commit.sha, force: false })
  })

  if ([ 409, 422 ].includes( response.status ) && ( await getHead( app )).commit !== head.commit )
    throw new BranchMoved()

  await assertSuccess( response )

  ownCommits.add( commit.sha )

  return commit.sha

}

/** Commits this server made. The build it runs is older than all of them. */

const ownCommits = new Set<string>()

export function isOwnCommit( commit: string ) {

  return ownCommits.has( commit )

}

/** Describes one file of a commit. */

function createEntry( path: string, change: FileChange ) {

  const entry = { path, mode: '100644', type: 'blob' }

  if ( typeof change === 'string' )
    return { ...entry, content: change }

  // This is how a file is left out of the new version

  return { ...entry, sha: change?.sha ?? null }

}

/** Tells whether a commit is part of the history that leads to another one. */

export async function containsCommit( app: GitHubApp, head: string, commit: string ) {

  const response = await requestRepository( app, `compare/${encodeURIComponent( commit )}...${encodeURIComponent( head )}?per_page=1` )

  // One of them is unknown, such as a build from commits that were never pushed

  if ( response.status === 404 )
    return false

  await assertSuccess( response )

  // The newest commit both have in common

  const { merge_base_commit: shared } = await response.json() as { merge_base_commit: { sha: string } }

  return shared.sha === commit

}

function encodePath( path: string ) {

  return path.split( '/' ).map( encodeURIComponent ).join( '/' )

}

// ---- [ HIDDEN REFS ]

/** Lists the refs under a name, such as `alchemy/…`. They are no branches, so nothing is deployed for them. */

export async function listRefs( app: GitHubApp, folder: string, etag = '' ) {

  const response = await requestRepository( app, `git/matching-refs/${encodePath( folder )}/`, { headers: { ...etag && { 'if-none-match': etag } } })

  // Nothing is new, which GitHub doesn't count as a request

  if ( response.status === 304 )
    return undefined

  await assertSuccess( response )

  const refs = await response.json() as { ref: string, object: { sha: string } }[]

  return {
    etag: response.headers.get( 'etag' ) ?? '',
    refs: refs.map(({ ref, object }) => ({ name: ref.split( '/' ).pop()!, version: object.sha }))
  }

}

/** Keeps a file in the repository, without a place in it yet. */

export async function addBlob( app: GitHubApp, content: Uint8Array ) {

  const { sha } = await callRepository<{ sha: string }>( app, 'git/blobs', {
    signal: AbortSignal.timeout( UPLOAD_TIMEOUT ),
    method: 'POST',
    body:   JSON.stringify({ content: Buffer.from( content ).toString( 'base64' ), encoding: 'base64' })
  })

  return sha

}

/** @returns undefined when it doesn't exist */

export async function readBlob( app: GitHubApp, id: string ) {

  const response = await requestRepository( app, `git/blobs/${id}`, { headers: { accept: 'application/vnd.github.raw+json' } })

  if ( response.status === 404 )
    return undefined

  await assertSuccess( response )

  return new Uint8Array( await response.arrayBuffer())

}

/**
 * Saves files under a hidden ref, unless someone else did since.
 *
 * @param files Text or the id of a blob, by path
 * @param previous The version these files are based on. Missing for a new ref.
 * @returns the new version
 * @throws {BranchMoved} when the ref is no longer at the previous version
 */

export async function saveRef( app: GitHubApp, name: string, files: Record<string, { sha: string } | { content: string }>, previous?: string ) {

  const tree = await callRepository<{ sha: string }>( app, 'git/trees', {
    method: 'POST',
    body:   JSON.stringify({ tree: Object.entries( files ).map(([ path, file ]) => ({ path, mode: '100644', type: 'blob', ...file })) })
  })

  const commit = await callRepository<{ sha: string }>( app, 'git/commits', {
    method: 'POST',
    body:   JSON.stringify({ message: 'Drafts', tree: tree.sha, parents: previous ? [ previous ] : [] })
  })

  const response = previous
    ? await requestRepository( app, `git/refs/${encodePath( name )}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha, force: false }) })
    : await requestRepository( app, 'git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/${name}`, sha: commit.sha }) })

  if ([ 409, 422 ].includes( response.status ))
    throw new BranchMoved()

  await assertSuccess( response )

  return commit.sha

}

// ---- [ HISTORY ]

interface CommitAnswer {
  sha:     string
  files?:  { filename: string, previous_filename?: string, status: string }[]
  commit:  { message: string, committer: { date: string } | null }
  parents: { sha: string }[]
}

/** One version in the history. Email addresses are left out. */

export interface Commit {
  message:     string
  version:     string
  committedAt: number
}

export interface CommitDetails extends Commit {
  files:   { path: string, status: string, oldPath: string }[]
  /** Missing for the very first version. */
  parent?: string
}

/**
 * Lists the versions of the branch, newest first.
 *
 * @param folder Only those that changed something in it. Empty for all.
 */

export async function listCommits( app: GitHubApp, folder: string, page: number, count: number ) {

  const query   = new URLSearchParams({ sha: app.branch, page: String( page ), per_page: String( count ), ...folder && { path: folder } })
  const commits = await callRepository<CommitAnswer[]>( app, `commits?${query}` )

  return commits.map( readCommitAnswer )

}

/** Loads one version, with the files it changed. */

export async function readCommit( app: GitHubApp, version: string ): Promise<CommitDetails | undefined> {

  const response = await requestRepository( app, `commits/${version}` )

  // GitHub answers 422 when no commit has this id

  if ([ 404, 422 ].includes( response.status ))
    return undefined

  await assertSuccess( response )

  const answer = await response.json() as CommitAnswer

  return {
    ...readCommitAnswer( answer ),
    files:  ( answer.files ?? []).map( file => ({ path: file.filename, status: file.status, oldPath: file.previous_filename ?? file.filename })),
    parent: answer.parents[0]?.sha
  }

}

function readCommitAnswer({ sha, commit }: CommitAnswer ): Commit {

  return {
    message:     commit.message,
    version:     sha,
    committedAt: Date.parse( commit.committer?.date ?? '' ) || 0
  }

}

// ---- [ REQUESTS ]

// A token works for an hour. It stays in memory, and is never logged or stored.

let access: { key: string, token: string, expiresAt: number } | undefined

async function callRepository<T>( app: GitHubApp, path: string, options?: RequestInit ) {

  const response = await requestRepository( app, path, options )

  await assertSuccess( response )

  return await response.json() as T

}

async function requestRepository( app: GitHubApp, path: string, options?: RequestInit ) {

  const url      = `repos/${app.repository}/${path}`
  const response = await request( app, url, await getToken( app ), options )

  if ( response.status !== 401 )
    return response

  // The token was withdrawn before its time

  access = undefined

  return request( app, url, await getToken( app ), options )

}

/** Exchanges the app's key for a token that can only change the content of this repository. */

async function getToken( app: GitHubApp ) {

  const key = `${app.apiUrl} ${app.appId} ${app.repository}`

  if ( access?.key === key && access.expiresAt > Date.now() + 60_000 )
    return access.token

  const proof        = createProof( app )
  const installation = await request( app, `repos/${app.repository}/installation`, proof )

  await assertSuccess( installation )

  const { id }   = await installation.json() as { id: number }
  const response = await request( app, `app/installations/${id}/access_tokens`, proof, {
    method: 'POST',
    body:   JSON.stringify({ permissions: { contents: 'write' }, repositories: [ app.repository.split( '/' )[1] ] })
  })

  await assertSuccess( response )

  const { token, expires_at: expiresAt } = await response.json() as { token: string, expires_at: string }

  access = { key, token, expiresAt: Date.parse( expiresAt ) }

  return token

}

/** Signs a short statement that this server holds the app's key. */

function createProof({ appId, privateKey }: GitHubApp ) {

  try {

    return signAppProof( appId, privateKey )

  }
  catch {

    throw createSetupError( 'The private key can\'t be read.' )

  }

}

async function request({ apiUrl }: GitHubApp, path: string, token: string, options: RequestInit = {}) {

  try {

    return await fetch( `${apiUrl}/${path}`, {
      ...options,

      // Following a redirect could hand the token to another server

      redirect: 'error',
      signal:   options.signal ?? AbortSignal.timeout( TIMEOUT ),
      headers:  {
        'accept':               'application/vnd.github+json',
        'user-agent':           'nuxt-alchemy',
        'authorization':        `Bearer ${token}`,
        'x-github-api-version': VERSION,
        ...options.headers
      }
    })

  }
  catch ( error ) {

    console.error( `[alchemy] No answer from GitHub: ${( error as Error ).message}` )

    throw createError({ statusCode: 502, message: 'Publishing didn\'t finish. Try again in a moment.' })

  }

}

/** Turns GitHub's refusals into something an owner understands. The details go to the server's log. */

async function assertSuccess( response: Response ) {

  if ( response.ok )
    return

  const { message } = await response.json().catch(() => ({})) as { message?: string }
  const isTemporary = response.status >= 500 || response.status === 429 || response.headers.has( 'retry-after' ) || response.headers.get( 'x-ratelimit-remaining' ) === '0'

  if ( !isTemporary )
    throw createSetupError( `GitHub answered ${response.status}: ${message ?? 'no reason given'}` )

  console.error( `[alchemy] GitHub answered ${response.status}: ${message ?? 'no reason given'}` )

  throw createError({ statusCode: 502, message: 'Publishing didn\'t finish. Try again in a moment.' })

}

function createSetupError( reason: string ) {

  console.error( `[alchemy] Publishing isn't set up correctly. ${reason}` )

  return createError({ statusCode: 500, message: 'Publishing isn\'t set up correctly. Ask a developer.' })

}
