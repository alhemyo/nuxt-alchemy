import { posix } from 'node:path'
import { getStore } from './store'
import { images, downloads } from '#alchemy/images'
import { collections } from '#alchemy/collections'
import { createError } from 'h3'
import { getPictures } from './drafts'
import { getStoredName } from '../../shared/files'
import { getDocumentId } from './locations'
import { IMAGES, IMAGE_FIELD } from './image-state'
import { CONTENT_PREFIX } from './commit-message'
import { findDocumentChanges } from './history-changes'

import {
  readCommit,
  listCommits,
  getGitHubApp,
  containsCommit,
  readRepositoryFile
} from './github'

import type { Editor } from './session'
import type { H3Event } from 'h3'
import type { ChangedDocument } from './history-changes'
import type { Commit, GitHubApp, CommitDetails } from './github'
import type { DocumentRef, HistoryEntry, ContentChange } from '../../types'

/** How many commits are looked at together, which is as many as GitHub gives. Those by developers are left out. */

const PAGE_SIZE = 100

/** Long runs of such commits are skipped, up to this many pages at once. */

const MAX_PAGES = 4

/** Titles from before editors wrote their own. */

const GENERATED = /^(?:Update (?:\d+ (?:pages, )?texts and values|.+ \([^()\s]+\.\w+\))|(?:Add|Delete) page \([^()\s]+\))$/

/** Ends every commit that Alchemy makes, and no other. */

const PUBLISHED_BY = /\nPublished by (.+)\s*$/

/** Lists what editors published, newest first. What developers changed in the code isn't theirs to undo. */

export async function getHistory( event: H3Event, editor: Editor, start: number ) {

  const app     = getHistoryApp( event )
  const folder  = getContentFolder( app )
  const entries = [] as HistoryEntry[]

  let page: number | undefined = start

  while ( page && !entries.length && page < start + MAX_PAGES ) {

    const listed: Commit[] = await explain( listCommits( app, folder, page, PAGE_SIZE ))

    entries.push( ...describeCommits( listed, editor ))

    page = listed.length === PAGE_SIZE ? page + 1 : undefined

  }

  return { next: page, entries }

}

/** Finds what one version changed, with the full values. */

export async function getVersionChanges( event: H3Event, version: unknown ) {

  const app = getHistoryApp( event )

  if ( typeof version !== 'string' || !/^[\da-f]{40}$/.test( version ))
    throw createError({ statusCode: 400, message: 'This version doesn\'t exist.' })

  return remember( changes, `${app.repository} ${version}`, async () => {

    const commit = await loadCommit( app, version )

    // GitHub also finds commits of other branches, and of copies that anyone can make

    if ( !commit || !await explain( containsCommit( app, app.branch, version )))
      throw createError({ statusCode: 404, message: 'This version doesn\'t exist.' })

    return [ ...findDocumentChanges( await loadDocuments( app, commit )), ...findImageDeletions( app, commit ) ]

  })

}

function getHistoryApp( event: H3Event ) {

  const app = getGitHubApp( event )

  if ( !app )
    throw createError({ statusCode: 400, message: 'Publishing isn\'t set up for this site yet.' })

  return app

}

// ---- [ LOADING ]

// A version never changes, so it is only loaded once

const commits = new Map<string, Promise<CommitDetails | undefined>>()
const changes = new Map<string, Promise<ContentChange[]>>()

function loadCommit( app: GitHubApp, version: string ) {

  return remember( commits, `${app.repository} ${version}`, () => explain( readCommit( app, version )), 300 )

}

function remember<T>( known: Map<string, Promise<T>>, key: string, load: () => Promise<T>, limit = 20 ) {

  const existing = known.get( key )

  if ( existing )
    return existing

  const result = load()

  known.set( key, result )

  // What failed is tried again the next time

  result.catch(() => known.delete( key ))

  if ( known.size > limit )
    known.delete( known.keys().next().value! )

  return result

}

/** Loads both sides of every document that a version changed. */

async function loadDocuments( app: GitHubApp, { files, parent, version }: CommitDetails ) {

  const documents = new Map<string, ChangedDocument>()

  await Promise.all( files.flatMap( file => {

    const before = file.status === 'added' || file.status === 'copied' || !parent ? undefined : findDocument( app, file.oldPath )
    const after  = file.status === 'removed' ? undefined : findDocument( app, file.path )

    return [
      before && load( before, 'before', file.oldPath, parent! ),
      after && load( after, 'after', file.path, version )
    ]

  }))

  // A file that moved is still the same document when its id stayed the same

  return [ ...documents.values() ].sort(( a, b ) => a.id.localeCompare( b.id ))

  async function load( reference: DocumentRef, side: 'before' | 'after', path: string, commit: string ) {

    const key = `${reference.collection} ${reference.id}`

    if ( !documents.has( key ))
      documents.set( key, { ...reference })

    documents.get( key )![side] = await explain( readRepositoryFile( app, path, commit ))

  }

}

/** Finds the uploaded images and files that a version deleted. New ones come with the content that shows them. */

function findImageDeletions( app: GitHubApp, { files }: CommitDetails ) {

  const starts = [ images, downloads ].map( item => getFolderStart( app, item.folder ))

  return files.flatMap<ContentChange>( file => {

    // GitHub takes a new picture that looks alike for the same one with another name

    const isGone = file.status === 'removed' || file.status === 'renamed'
    const start  = isGone ? starts.find( item => file.oldPath.startsWith( item )) : undefined
    const name   = start === undefined ? '' : file.oldPath.slice( start.length )

    return name && getStoredName( `/${name}` ) === name ? [{ id: name, base: null, field: IMAGE_FIELD, value: { action: 'delete' }, collection: IMAGES }] : []

  })

}

/** Finds the document behind a file in the repository, if editors can change it. */

function findDocument( app: GitHubApp, path: string ): DocumentRef | undefined {

  for ( const { name, sources } of collections ) {

    for ( const source of sources ) {

      const start = getFolderStart( app, source.folder )
      const id    = path.startsWith( start ) ? getDocumentId( path.slice( start.length ), name, source ) : undefined

      if ( id )
        return { id, collection: name }

    }

  }

  return undefined

}

/** Finds the folder that holds all content and images, so GitHub leaves out versions that didn't touch it. */

function getContentFolder( app: GitHubApp ) {

  const [ first = [], ...others ] = [ images, downloads, ...collections.flatMap( item => item.sources ) ].map( source => getFolderStart( app, source.folder ).split( '/' ).filter( Boolean ))

  const end = first.findIndex(( part, index ) => others.some( other => other[index] !== part ))

  return ( end === -1 ? first : first.slice( 0, end )).join( '/' )

}

/** The start of every path in a folder of the project: `site/content/`, or nothing for the top one. */

function getFolderStart( app: GitHubApp, folder: string ) {

  const path = posix.join( app.folder, folder ).replace( /^\.?\/|\/$/g, '' )

  return path === '.' || !path ? '' : `${path}/`

}

/** GitHub's helpers speak of publishing, which isn't what happens here. */

async function explain<T>( work: Promise<T> ) {

  try {

    return await work

  }
  catch ( error ) {

    if (( error as { statusCode?: number }).statusCode !== 502 )
      throw error

    throw createError({ statusCode: 502, message: 'The history didn\'t load. Try again in a moment.' })

  }

}

// ---- [ DESCRIBING ]

/** Picks what was published with Alchemy, and adds who did it. Only this site's own editors have a picture. */

function describeCommits( listed: Commit[], { email }: Editor ) {

  const pictures = getPictures()

  return listed.flatMap<HistoryEntry>(({ message, version, committedAt }) => {

    const author = message.match( PUBLISHED_BY )?.[1]

    if ( !author )
      return []

    const publisher = getStore().publications.find( version )

    return {
      name:        publisher?.editorName ?? author,
      isOwn:       publisher?.editorEmail === email,
      picture:     publisher && pictures.get( publisher.editorEmail ),
      summary:     summarize( message ),
      version,
      publishedAt: committedAt
    }

  })

}

/**
 * Tells what was published, in the words of the editor. Older versions have none, so their list of changes is
 * summed up: "Hero title and 2 more".
 */

export function summarize( message: string ) {

  const title = message.split( '\n' )[0]!

  if ( !GENERATED.test( title ))
    return title.startsWith( CONTENT_PREFIX ) ? title.slice( CONTENT_PREFIX.length ) : title

  const lines = [ ...message.matchAll( /^- (.+) \([^()]+\)$/gm ) ].map( match => match[1]! )
  const names = [ ...new Set( lines.map( getName )) ]

  if ( !names.length )
    return title

  return names.length > 2 ? `${names[0]} and ${names.length - 1} more` : names.join( ' and ' )

}

function getName( line: string ) {

  switch ( line ) {
    case 'text':           return 'Text'
    case 'Add page':       return 'New page'
    case 'Published':      return 'Show on the site'
    case 'Delete page':    return 'Removed page'
    case 'Delete picture': return 'Removed picture'
    default:               return line
  }

}
