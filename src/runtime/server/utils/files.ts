import { realpath } from 'node:fs/promises'
import { sep, resolve } from 'node:path'
import { getLocations } from './locations'

import type { EditableSource } from '../../types'

/**
 * Finds the file behind a document id, using only the locations set in `content.config.ts`.
 *
 * @returns undefined when no source contains the file
 */

export async function findContentFile( id: string, sources: EditableSource[] ) {

  for ( const { source, path } of getLocations( id, sources )) {

    const file = await resolveInside( source.cwd, path )

    if ( file )
      return file

  }

  return undefined

}

/** Finds the place a new file must have to get this id. */

export function findNewFile( id: string, sources: EditableSource[] ) {

  const [ location ] = getLocations( id, sources )

  return location && resolve( location.source.cwd, location.path )

}

/** Follows symlinks before checking, so a link can't lead out of the content folder. */

async function resolveInside( folder: string, path: string ) {

  try {

    const root = await realpath( folder )
    const file = await realpath( resolve( root, path ))

    return file.startsWith( root + sep ) ? file : undefined

  }
  catch {

    return undefined

  }

}
