import { openFile } from './pages'
import { getSlug, OLD_ADDRESSES } from './page-ids'
import { readYaml, writeYamlList, writeYamlField } from './yaml'

/** Reads the old addresses from the source of a page, or from what Nuxt Content made of it. */

export function readOldAddresses( id: string, source: string ) {

  return getOldAddresses( readYaml( openFile( id, source )?.fields ?? '' ))

}

/** Reads them from the fields of a file. */

export function getOldAddresses( fields: Record<string, unknown> | null | undefined ) {

  const slugs = fields?.[OLD_ADDRESSES]

  // A developer may have written a number, or a single address

  return ( Array.isArray( slugs ) ? slugs : slugs ? [ slugs ] : []).map( String )

}

/**
 * Notes in the source of a page that it goes from one address to another.
 *
 * @returns undefined when the file is written in a way that makes this unsafe
 */

export function noteOldAddress( id: string, source: string, to: string ) {

  const before = readOldAddresses( id, source )

  // Going back makes an old address the real one again

  return writeOldAddresses( id, source, [ ...before.filter( slug => slug !== getSlug( id )), getSlug( id ) ].filter( slug => slug !== to ))

}

/** Leaves them out of a copy, as old links lead to the original. */

export function removeOldAddresses( id: string, source: string ) {

  return readOldAddresses( id, source ).length ? writeOldAddresses( id, source, []) : source

}

function writeOldAddresses( id: string, source: string, slugs: string[] ) {

  const file = openFile( id, source )

  if ( !file )
    return undefined

  const cleared = readYaml( file.fields )?.[OLD_ADDRESSES] === undefined ? file.fields : writeYamlField( file.fields, [ OLD_ADDRESSES ], undefined )
  const fields  = cleared !== undefined && slugs.length ? writeYamlList( cleared, [ OLD_ADDRESSES ], slugs.map( value => ({ value }))) : cleared

  return fields === undefined ? undefined : file.write( fields )

}
