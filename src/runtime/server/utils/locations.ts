import { posix } from 'node:path'
import { minimatch } from 'minimatch'

import type { EditableSource } from '../../types'

/** Lists every place the project's sources allow for a document id, the most likely one first. */

export function getLocations( id: string, sources: EditableSource[] ) {

  // Ids look like `home/home.yml`: the collection name, the URL prefix, then the path

  const idPath = id.split( '/' ).slice( 1 ).join( '/' )

  if ( idPath.split( '/' ).includes( '..' ))
    return []

  return sources.flatMap( source => getPossiblePaths( idPath, source )
    .filter( path => minimatch( path, source.include, { dot: true }))
    .filter( path => !source.exclude.some( pattern => minimatch( path, pattern, { dot: true })))
    .map( path => ({ path, source }))
  )

}

/**
 * Finds the id of a document from its path inside the folder of a source, the way Nuxt Content does.
 *
 * @returns undefined when the source doesn't take the file
 */

export function getDocumentId( path: string, collection: string, source: EditableSource ) {

  const fixed = source.include.includes( '*' ) ? source.include.split( '*' )[0]! : ''

  if ( !path.startsWith( fixed ))
    return undefined

  const id = posix.join( collection, source.prefix, path.slice( fixed.length ))

  return getLocations( id, [ source ] ).some( location => location.path === path ) ? id : undefined

}

/** The id leaves out the fixed part of a pattern when the source has its own URL prefix. */

function getPossiblePaths( idPath: string, source: EditableSource ) {

  const prefix = source.prefix.replace( /^\/|\/$/g, '' )
  const fixed  = source.include.includes( '*' ) ? source.include.split( '*' )[0]! : ''
  const path   = prefix && idPath.startsWith( `${prefix}/` ) ? idPath.slice( prefix.length + 1 ) : idPath

  return [ ...new Set([ idPath, path, posix.join( fixed, path ) ]) ]

}
