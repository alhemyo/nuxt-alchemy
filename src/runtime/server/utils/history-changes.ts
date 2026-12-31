import { openFile } from './pages'
import { readYaml } from './yaml'
import { checkList, addItemIds } from './lists'
import { PAGE_FIELD, getPageLanguages } from './page-state'
import { readOldAddresses } from './old-addresses'
import { getSlug, getMovedId } from './page-ids'
import { validateValue } from './changes'
import { findFieldSchema } from './schema'
import { isDeepStrictEqual } from 'node:util'
import { readStored, TEXT_FIELD } from './published'
import { getFieldKind, getFieldDefinitions } from './definitions'
import { translateId, getMainCollection, getEditableCollection } from './collections'

import type { PageChange, MovedAddress } from './page-state'
import type { FieldValue, DocumentRef, ContentChange, EditableCollection } from '../../types'

/** A document in one version of the site. A side is missing when the file wasn't there. */

export interface ChangedDocument extends DocumentRef {
  after?:  string
  before?: string
  /** The last part of its address before, when that is another one. */
  from?:   string
}

/**
 * Finds what changed in a version, field by field.
 *
 * A page that was added, deleted or moved is one change, with its translations.
 */

export function findDocumentChanges( changed: ChangedDocument[] ) {

  const documents = joinMoved( changed )

  return documents.flatMap<ContentChange>( document => {

    const { id, after, before } = document

    const collection = getEditableCollection( document.collection )
    const reference  = { id, collection: collection.name }
    const isWhole    = after === undefined || before === undefined

    if ( isWhole && !collection.main )
      return [{ ...reference, field: PAGE_FIELD, base: null, value: describePage( document, documents ) }]

    if ( isWhole && isPartOfPage( document, documents ))
      return []

    const move: ContentChange[] = document.from !== undefined && !collection.main
      ? [{ ...reference, field: PAGE_FIELD, base: null, value: { to: getSlug( id ), from: document.from, action: 'move' } satisfies MovedAddress }]
      : []

    return [ ...move, ...findFieldChanges( document, collection ) ]

  })

}

/** Puts both sides of a page together that got another address. Git has them as two files. */

function joinMoved( documents: ChangedDocument[] ) {

  const joined = new Map<ChangedDocument, ChangedDocument | undefined>()
  const find   = ({ id, collection }: DocumentRef ) => documents.find( item => item.id === id && item.collection === collection )

  for ( const document of documents ) {

    const { id, after, before, collection } = document

    if ( after === undefined || before !== undefined || getEditableCollection( collection ).main )
      continue

    // The last address it had is the one it came from

    const from = readOldAddresses( id, after ).findLast( slug => {
      const old = find({ id: getMovedId( id, slug ), collection })
      return old && old.after === undefined
    })

    if ( from === undefined )
      continue

    const targets = getPageLanguages( document )

    for ( const [ index, page ] of getPageLanguages({ id: getMovedId( id, from ), collection }).entries()) {

      const old  = find( page )
      const next = find( targets[index]! )

      if ( old )
        joined.set( old, undefined )

      if ( next )
        joined.set( next, { ...next, from, before: old?.before })

    }

  }

  return documents.flatMap( document => joined.has( document ) ? joined.get( document ) ?? [] : document )

}

/** Finds the document of the main language that the same version added or deleted along with a translation. */

function isPartOfPage( document: ChangedDocument, documents: ChangedDocument[] ) {

  return documents.some( item => isTranslation( document, item ) && ( item.before === undefined ) === ( document.before === undefined ) && ( item.after === undefined ) === ( document.after === undefined ))

}

function isTranslation( document: DocumentRef, original: DocumentRef ) {

  const own  = getEditableCollection( document.collection )
  const main = getMainCollection( own )

  return main?.name === original.collection && translateId( document.id, own, main ) === original.id

}

function describePage( document: ChangedDocument, documents: ChangedDocument[] ): PageChange {

  if ( document.after !== undefined )
    return { action: 'create', source: document.after }

  const deleted = [ document, ...documents.filter( item => item.after === undefined && isTranslation( item, document )) ]

  return { action: 'delete', sources: Object.fromEntries( deleted.map( item => [ item.collection, item.before! ])) }

}

/** Compares the fields and the text of two versions of a file. Without a file, there is nothing in them. */

export function findFieldChanges({ id, after, before }: ChangedDocument, collection: EditableCollection ) {

  const [ old, current ] = [ before, after ].map( source => readFile( id, source, collection ))

  // Not a type of file that can be edited, or one that a developer broke

  if ( !old || !current )
    return []

  const reference = { id, collection: collection.name }

  const changes = getFieldDefinitions( collection.schema ).map<ContentChange>(({ field }) => ({
    ...reference,
    field,
    base:  readStored( old.content, field, collection ),
    value: readStored( current.content, field, collection )
  }))

  if ( old.text.trim() !== current.text.trim())
    changes.push({ ...reference, field: TEXT_FIELD, base: old.text, value: current.text })

  return changes.filter( change => !isDeepStrictEqual( change.base, change.value ))

}

function readFile( id: string, source: string | undefined, collection: EditableCollection ) {

  const file   = openFile( id, source ?? '' )
  const parsed = file && ( file.fields.trim() ? readYaml( file.fields ) : {})

  return parsed && { text: file.text ?? '', content: addItemIds( parsed, collection ) }

}

/** Tells whether the schema still allows an older value. */

export function isAllowed({ field, collection: name }: ContentChange, value: unknown ) {

  if ( field === TEXT_FIELD )
    return true

  const collection = getEditableCollection( name )
  const schema     = findFieldSchema( collection.schema, field )
  const kind       = getFieldKind( schema )

  if ( !schema || !kind )
    return false

  return !( kind === 'list' ? checkList( collection, field, value ) : validateValue( schema, kind, value as FieldValue | null ).problem )

}
