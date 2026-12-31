import { createError } from 'h3'
import { existsSync } from 'node:fs'
import { getMovedId } from './page-ids'
import { noteOldAddress } from './old-addresses'
import { createLinkWriter, writeFileLinks } from './page-links'
import { join, dirname, basename } from 'node:path'
import { openFile } from './pages'
import { hasText } from './markdown'
import { writeEdit } from './text-edits'
import { isFromText } from './generated'
import { isAsSeen, validateChange } from './changes'
import { findNewFile, findContentFile } from './files'
import { rm, mkdir, rename, readFile, writeFile } from 'node:fs/promises'
import { getPageLanguages } from './page-state'
import { translateId, getMainCollection, getEditableCollection } from './collections'
import { startItem } from './translations'
import { getField, setField } from '../../shared/fields'
import { findList, getFieldDefinitions } from './definitions'
import { getFilePath, writeItemIds, writeListValue } from './sources'
import { readYaml, writeYamlList, writeYamlField } from './yaml'

import {
  addItemIds,
  applyEntries,
  createConflict,
  planListChange,
  getListDefinition
} from './lists'

import type { FileChange } from './undo'
import type { ContentFile } from './pages'
import type { AddressChange } from './page-links'

import type {
  TextEdit,
  ListChange,
  DocumentRef,
  FieldChange,
  EditableCollection
} from '../../types'

/** Returns the changed source, or undefined when the change can't be made safely. */

type SourceEditor = ( source: string, content: Record<string, unknown> ) => string | undefined

type FileEditor = ( file: ContentFile ) => string | undefined | Promise<string | undefined>

// Writes run one after another, so two quick saves can't overwrite each other

let lastWrite: Promise<unknown> = Promise.resolve()

/**
 * Validates one value and writes it to its content file.
 *
 * @returns the value as it was stored, and what became of the file
 */

export async function saveToFile( change: FieldChange ) {

  const { value, schema, collection } = validateChange( change )

  const canStart = await hasOriginalField( change, collection )

  const file = await editFile( change, collection, ( source, content ) => {

    const path    = getFilePath( content, change.field )
    const current = getField( content, change.field ) ?? null

    if ( !path && canStart && change.previous === null )
      return addTranslatedItem( source, content, { ...change, value }, collection )

    if ( !path || ( !isAsSeen( schema, current, change.previous ) && !isFromText( change, current )))
      throw createConflict()

    return writeYamlField( source, path, value === null && schema.isOptional ? undefined : value )

  })

  return { file, value }

}

/**
 * Changes one list in its content file.
 *
 * @returns the list as it is now and as it was before, and what became of the file
 */

export async function saveListToFile( change: ListChange ) {

  const collection = getEditableCollection( change.collection )

  getListDefinition( collection, change.field )

  let result: unknown[] = []
  let before: unknown[] = []

  const file = await editFile( change, collection, ( source, content ) => {

    const path  = change.field.split( '.' )
    const items = getField( content, change.field ) ?? []

    if ( !Array.isArray( items ))
      return undefined

    const entries = planListChange( change, collection, items )

    before = items
    result = applyEntries( items, entries )

    // The ids so far came from the positions, which are about to change

    const withIds = writeItemIds( source, path, items )

    return withIds === undefined ? undefined : writeYamlList( withIds, path, entries )

  })

  return { file, before, items: result }

}

/** Starts the translation of an item, with its first field. */

function addTranslatedItem( source: string, content: Record<string, unknown>, change: FieldChange, collection: EditableCollection ) {

  const list = findList( getFieldDefinitions( collection.schema ), change.field )

  if ( !list )
    return undefined

  const path   = change.field.slice( list.field.length + 1 )
  const items  = ( getField( content, list.field ) ?? []) as unknown[]
  const target = startItem( structuredClone( items ), path )

  setField( target, path, change.value ?? undefined )

  return writeListValue( source, list.field, items, target, collection )

}

/** Tells whether the file of the main language has the item that a field belongs to. */

async function hasOriginalField({ id, field }: FieldChange, collection: EditableCollection ) {

  const file = await findOriginalFile( id, collection )
  const list = findList( getFieldDefinitions( collection.schema ), field )

  if ( !file || !list )
    return false

  const content = readYaml( openFile( file, await readFile( file, 'utf8' ))?.fields ?? '' )
  const item    = field.slice( list.field.length + 1 ).split( '.' )[0]!

  return getField( content && addItemIds( content, getMainCollection( collection )! ), `${list.field}.${item}` ) !== undefined

}

async function findOriginalFile( id: string, collection: EditableCollection ) {

  const main       = getMainCollection( collection )
  const originalId = main && translateId( id, collection, main )

  return originalId ? findContentFile( originalId, main.sources ) : undefined

}

/** Finds where the first translation of a page goes. The page must exist in the main language. */

async function findTranslationFile({ id }: DocumentRef, collection: EditableCollection ) {

  return await findOriginalFile( id, collection ) ? findNewFile( id, collection.sources ) : undefined

}

/** Changes the text of a Markdown page in its content file. */

export function saveTextToFile( edit: TextEdit ) {

  const collection = getEditableCollection( edit.collection )

  return changeFile( edit, collection, async file => {

    if ( file.text === undefined )
      return undefined

    // A page without a translation starts from the main language

    const originalFile = hasText( file.text ) ? undefined : await findOriginalFile( edit.id, collection )
    const original     = originalFile && openFile( originalFile, await readFile( originalFile, 'utf8' ))?.text

    return file.write( file.fields, writeEdit( original ?? file.text, edit ))

  })

}

/** Adds the file of a new page. Never replaces one, also when Nuxt Content doesn't know it yet. */

export async function createPageFile( reference: DocumentRef, source: string ) {

  const path = findNewFile( reference.id, getEditableCollection( reference.collection ).sources )

  if ( !path )
    throw createError({ statusCode: 400, message: 'Pages can\'t be added here.' })

  await mkdir( dirname( path ), { recursive: true })

  try {

    await writeFile( path, source, { flag: 'wx' })

  }
  catch ( error ) {

    if (( error as { code?: string }).code !== 'EEXIST' )
      throw error

    throw createError({ statusCode: 422, message: 'Some fields need your attention.', data: { problems: { $slug: 'Another page already has this address.' } } })

  }

}

/** Deletes the files of a page in all languages. */

export async function deletePageFiles( reference: DocumentRef ) {

  const files = await Promise.all( getPageLanguages( reference ).map( item => findContentFile( item.id, getEditableCollection( item.collection ).sources )))

  await Promise.all( files.filter( file => file !== undefined ).map( file => rm( file )))

}

/**
 * Gives the files of a page another name in all languages, and changes the links to it.
 *
 * @param linking Everything on the site with such a link
 */

export function movePageFiles( reference: DocumentRef, change: AddressChange, linking: DocumentRef[] ) {

  return queue( async () => {

    const targets = getPageLanguages({ ...reference, id: getMovedId( reference.id, change.to ) })

    const files = await Promise.all( getPageLanguages( reference ).map( async ( page, index ) => {
      const from = await findContentFile( page.id, getEditableCollection( page.collection ).sources )
      return from ? [{ from, to: join( dirname( from ), basename( targets[index]!.id )) }] : []
    }))

    const noted = files[0]?.[0] && noteOldAddress( reference.id, await readFile( files[0][0].from, 'utf8' ), change.to )

    if ( noted === undefined )
      throw createError({ statusCode: 422, message: 'This can\'t be changed here, because of how the content file is written. Ask a developer.' })

    if ( files.flat().some( file => existsSync( file.to )))
      throw createError({ statusCode: 422, message: 'Some fields need your attention.', data: { problems: { $slug: 'Another page already has this address.' } } })

    await writeFile( files[0]![0]!.from, noted )
    await changeLinks( change, linking )
    await Promise.all( files.flat().map( file => rename( file.from, file.to )))

  })

}

async function changeLinks( change: AddressChange, linking: DocumentRef[] ) {

  const write = createLinkWriter([ change ])

  await Promise.all( linking.map( async ({ id, collection: name }) => {

    const collection = getEditableCollection( name )
    const path       = await findContentFile( id, collection.sources )
    const source     = path && await readFile( path, 'utf8' )

    if ( source )
      await writeFile( path, writeFileLinks( path, source, collection, write ))

  }))

}

/** Changes the fields of a file. */

function editFile( reference: DocumentRef, collection: EditableCollection, edit: SourceEditor ) {

  return changeFile( reference, collection, file => {

    const content = readYaml( file.fields )
    const result  = content && edit( file.fields, addItemIds( content, collection ))

    return result === undefined ? undefined : file.write( result )

  })

}

function changeFile( reference: DocumentRef, collection: EditableCollection, edit: FileEditor ): Promise<FileChange> {

  return queue( async () => {

    const current = await findContentFile( reference.id, collection.sources )
    const file    = current ?? await findTranslationFile( reference, collection )

    const before  = current && await readFile( current, 'utf8' )
    const opened  = file && openFile( file, before ?? '' )

    if ( !opened )
      throw createError({ statusCode: 404, message: 'The file for this content can\'t be edited yet.' })

    const result = await edit( opened )

    if ( result === undefined )
      throw createError({ statusCode: 422, message: 'This can\'t be changed here, because of how the content file is written. Ask a developer.' })

    if ( !current )
      await mkdir( dirname( file ), { recursive: true })

    await writeFile( file, result )

    return { before, path: file, after: result }

  })

}

/** Puts a file back as it was, unless someone changed it since. One that a change made goes away again. */

export function restoreFile({ path, after, before }: FileChange ) {

  return queue( async () => {

    const current = await readFile( path, 'utf8' ).catch(() => undefined )

    if ( current !== before )
      throw createConflict()

    if ( after === undefined )
      await rm( path )
    else
      await writeFile( path, after )

  })

}

function queue<T>( work: () => Promise<T> ) {

  const write = lastWrite.then( work )

  // A failed write must not block the ones after it

  lastWrite = write.catch(() => undefined )

  return write

}
