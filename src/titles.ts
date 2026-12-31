import { extname } from 'node:path'
import { parseDocument } from 'yaml'

import type { Generated } from './runtime/server/utils/generated'

const FRONT_MATTER = /^---\r?\n(.*?)\r?\n---(?:\r?\n|$)/s
const HEADING      = /^#\s+\S/m

/**
 * Tells whether a content file says what its title is.
 *
 * Without one, Nuxt Content makes it up from the file name.
 */

export function hasTitle( path: string, source: string ) {

  const type = extname( path )

  // The first heading of a Markdown page is its title too

  if ( type === '.md' )
    return hasTitleField( source.match( FRONT_MATTER )?.[1] ?? '' ) || HEADING.test( source.replace( FRONT_MATTER, '' ))

  // JSON can be read as YAML. Other types keep what Nuxt Content makes of them.

  return ![ '.yml', '.yaml', '.json' ].includes( type ) || hasTitleField( source )

}

/** What Alchemy needs to know about a page, after Nuxt Content has parsed its file. */

interface ParsedPage {
  title?:       unknown
  description?: unknown
}

/**
 * Notes which values Nuxt Content made up, because the file doesn't say them.
 *
 * @returns undefined for a file that isn't Markdown
 */

export function findGenerated( path: string, source: string, { title, description }: object & ParsedPage ): Generated | undefined {

  if ( extname( path ) !== '.md' )
    return undefined

  const fields = readFields( source.match( FRONT_MATTER )?.[1] ?? '' )
  const seo    = ( fields?.seo ?? {}) as Record<string, unknown>

  return {
    ...!fields?.title && Boolean( title ) && { title: String( title ) },
    ...!fields?.description && { description: String( description ?? '' ) },
    seo: [ 'title', 'description' ].filter( key => !seo[key] )
  }

}

function readFields( source: string ) {

  return parseDocument( source ).toJS() as Record<string, unknown> | null

}

function hasTitleField( source: string ) {

  return Boolean( readFields( source )?.title )

}
