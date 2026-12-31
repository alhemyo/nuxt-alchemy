import { posix } from 'node:path'
import { getLocations } from './locations'
import { readRepositoryFile } from './github'

import type { Head, GitHubApp } from './github'
import type { DocumentRef, EditableCollection } from '../../types'

/** Finds the file of a document in the repository, or the place for a new one. */

export async function findFile( app: GitHubApp, head: Head, { id }: DocumentRef, { sources }: EditableCollection ) {

  const paths = getLocations( id, sources )
    .map(({ path, source }) => posix.join( app.folder, source.folder, path ))
    .filter( path => !path.startsWith( '../' ))

  for ( const path of paths ) {

    const source = await readRepositoryFile( app, path, head.commit )

    if ( source !== undefined )
      return { path, source }

  }

  return paths[0] ? { path: paths[0], source: undefined } : undefined

}
