import { join } from 'node:path'
import { readdirSync, readFileSync } from 'node:fs'

/** Folders that never hold a page of the site. */

const IGNORED = new Set([ 'dist', 'server', 'public', 'content', 'node_modules' ])

const CALL     = /\buseAlchemyPage\(\s*(['"`])([^'"`]*)\1/g
const COMMENTS = /\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|^\s*\/\/.*$/gm

/** Finds the pages a file loads with `useAlchemyPage( 'home' )`. */

export function readPageNames( source: string ) {

  // Most files have none, and need no closer look

  if ( !source.includes( 'useAlchemyPage' ))
    return []

  return [ ...source.replace( COMMENTS, '' ).matchAll( CALL ) ].map( match => match[2]! )

}

/**
 * Finds every page the site's code names. They have to be known before the site runs, because each one
 * needs a place for its content.
 *
 * @param folders Source folders of the project and its layers
 */

export function findPageNames( folders: string[] ) {

  const names = folders.flatMap( folder => findSources( folder )).flatMap( file => readPageNames( readFileSync( file, 'utf8' )))

  return [ ...new Set( names ) ].sort()

}

function findSources( folder: string ): string[] {

  return readFolder( folder ).flatMap( entry => {

    const path = join( folder, entry.name )

    if ( entry.isDirectory())
      return entry.name.startsWith( '.' ) || IGNORED.has( entry.name ) ? [] : findSources( path )

    return /\.(vue|[jt]sx?)$/.test( entry.name ) ? [ path ] : []

  })

}

/** A layer doesn't need to have a source folder. */

function readFolder( folder: string ) {

  try {

    return readdirSync( folder, { withFileTypes: true })

  }
  catch {

    return []

  }

}
