import { openFile } from './pages'
import { readYaml } from './yaml'
import { addItemIds } from './lists'
import { collections } from '#alchemy/collections'
import { readStored } from './published'
import { writeStored } from './sources'
import { getFieldDefinitions } from './definitions'
import { isGroup, getField, setField } from '../../shared/fields'

import type { FieldDefinition, EditableCollection } from '../../types'

/** A page that goes to another address. */

export interface AddressChange {
  /** Its address so far, without a language. */
  path: string
  /** The last part of the new address. */
  to:   string
}

/** Turns the address of a link into the new one. Links to anything else stay as they are. */

export type LinkWriter = ( address: string ) => string

// Code shows an address, and links to nothing

const CODE  = /^(?<fence>`{3,}|~{3,})[\s\S]*?^\k<fence>|`[^`\n]*`/
const LINKS = /(?<start>\]\(\s*<?|^ {0,3}\[[^\]]+\]:\s*<?|[\w-]=["'])(?<address>\/[^)\s"'>]*)/
const PARTS = new RegExp( `${CODE.source}|${LINKS.source}`, 'gm' )

/** Prepares changing links to pages that move. Their language, and what comes after `?` and `#`, stay. */

export function createLinkWriter( changes: AddressChange[] ): LinkWriter {

  const locales = new Set( collections.map( item => item.locale ).filter( Boolean ))
  const targets = new Map( changes.map( change => [ change.path, change.to ]))

  return address => {

    const [ , path = '', rest = '' ] = address.match( /^(\/[^?#]*?)(\/?(?:[?#].*)?)$/s ) ?? []
    const [ , first, ...others ]     = path.split( '/' )

    const to = targets.get( decode( path )) ?? ( locales.has( first ) ? targets.get( decode( `/${others.join( '/' )}` )) : undefined )

    return to === undefined ? address : `${path.slice( 0, path.lastIndexOf( '/' ) + 1 )}${to}${rest}`

  }

}

function decode( path: string ) {

  try {

    return decodeURI( path )

  }
  catch {

    return path

  }

}

/** Changes the links in a Markdown text, and nothing else. */

export function writeTextLinks( text: string, write: LinkWriter ) {

  return text.replace( PARTS, ( part, ...found ) => {
    const { start, address } = found.at( -1 ) as { start?: string, address?: string }
    return start === undefined ? part : `${start}${write( address! )}`
  })

}

/** Changes the links in the value of a field, also inside a list. */

export function writeValueLinks( value: unknown, definition: FieldDefinition | undefined, write: LinkWriter ): unknown {

  if ( definition?.kind === 'list' && Array.isArray( value ))
    return value.map( item => writeItemLinks( item, definition.fields ?? [], write ))

  if ( typeof value !== 'string' )
    return value

  if ( definition?.kind === 'markdown' )
    return writeTextLinks( value, write )

  return definition?.kind === 'link' ? write( value ) : value

}

function writeItemLinks( item: unknown, fields: FieldDefinition[], write: LinkWriter ) {

  if ( !isGroup( item ))
    return writeValueLinks( item, fields[0], write )

  const result = structuredClone( item )

  for ( const definition of fields ) {

    const before = getField( item, definition.field )
    const after  = writeValueLinks( before, definition, write )

    if ( after !== before )
      setField( result, definition.field, after )

  }

  return result

}

/** Changes the links in a content file. Where that isn't safe, a link stays, as the old address works too. */

export function writeFileLinks( path: string, source: string, collection: EditableCollection, write: LinkWriter ) {

  const file = openFile( path, source )

  if ( !file || !readYaml( file.fields ))
    return source

  const fields = getFieldDefinitions( collection.schema ).reduce(( result, definition ) => {

    const content = addItemIds( readYaml( result )!, collection )
    const before  = readStored( content, definition.field, collection )
    const after   = writeValueLinks( before, definition, write )

    return JSON.stringify( after ) === JSON.stringify( before ) ? result : writeStored( result, content, definition.field, after, collection ) ?? result

  }, file.fields )

  return file.write( fields, file.text === undefined ? undefined : writeTextLinks( file.text, write ))

}
