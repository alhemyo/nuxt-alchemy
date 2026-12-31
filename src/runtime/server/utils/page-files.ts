import { openFile } from './pages'
import { findDraft, getDrafts } from './drafts'
import { findText, readPageFile } from './page-text'
import { readYaml } from './yaml'
import { addItemIds } from './lists'
import { createError } from 'h3'
import { writeStored } from './sources'
import { isDeepStrictEqual } from 'node:util'
import { getEditableCollection } from './collections'
import { readStored, TEXT_FIELD, OTHER_FIELDS, getPublishedValues } from './published'

import type { DocumentRef, EditableCollection } from '../../types'

/**
 * Writes the file of a page as it would be now, with everything that changed since the build.
 *
 * @param withDrafts Whether to include what only editors see
 * @returns undefined when the page has no file in this language
 */

export async function writeCurrentFile( reference: DocumentRef, withDrafts: boolean ) {

  const collection = getEditableCollection( reference.collection )
  const published  = getPublishedValues( reference ).filter( item => !isOther( item.field ))
  const drafts     = withDrafts ? getDrafts().filter( draft => draft.id === reference.id && draft.collection === reference.collection && !isOther( draft.field )) : []

  const [ found, page ] = await Promise.all([ readPageFile( reference, withDrafts ), findText( reference, withDrafts ) ])

  const draftText = withDrafts ? findDraft({ ...reference, field: TEXT_FIELD })?.value as string | undefined : undefined
  const text      = draftText ?? ( page?.isOwn ? page.text : undefined )

  // A translation can be newer than the build, which then has no file for it

  const file = found ?? ( published.length || text !== undefined ? openFile( reference.id, '' ) : undefined )

  if ( !file )
    return undefined

  let { fields } = file

  for ( const { field, value, superseded } of published ) {
    if ( superseded.some( old => isDeepStrictEqual( old, readStored( readContent( fields, collection ), field, collection ))))
      fields = write( fields, field, value )
  }

  for ( const { field, value } of drafts )
    fields = write( fields, field, value )

  return file.write( fields, text )

  function write( source: string, field: string, value: unknown ) {

    const result = writeStored( source, readContent( source, collection ), field, value, collection )

    if ( result === undefined )
      throw createError({ statusCode: 422, message: 'This isn\'t possible here, because of how the content file is written. Ask a developer.' })

    return result

  }

}

/** Tells whether two versions of a file say the same, however they are written. */

export function isSamePage( id: string, a: string | undefined, b: string | undefined, collection: EditableCollection ) {

  if ( a === undefined || b === undefined )
    return a === b

  const [ one, other ] = [ a, b ].map( source => {
    const file = openFile( id, source )!
    return { text: file.text?.trim(), content: readContent( file.fields, collection ) }
  })

  return isDeepStrictEqual( one, other )

}

function readContent( source: string, collection: EditableCollection ) {

  return addItemIds( readYaml( source ) ?? {}, collection )

}

function isOther( field: string ) {

  return ( OTHER_FIELDS as readonly string[] ).includes( field )

}
