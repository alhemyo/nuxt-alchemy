import { getStore } from './store'
import { updateDraft } from './drafts'
import { createConflict } from './lists'
import { findCurrentText } from './texts'
import { isDeepStrictEqual } from 'node:util'
import { getPublishedDocument } from './document'
import { bringBackUploads } from './image-changes'
import { findMissingUploads, assertUploadsRemain } from './uploads'
import { getEditableCollection } from './collections'
import { readStored, TEXT_FIELD } from './published'
import { createMemory, getMemoryFile } from './memory'

import type { Editor } from './session'
import type { H3Event } from 'h3'
import type { DraftMark } from './store'
import type { DocumentRef } from '../../types'

type FieldRef = DocumentRef & { field: string }

/** One saved change of a draft. */

interface DraftChange {
  /** Whose draft it was, when an assistant made it. */
  mark?:     DraftMark
  after:     unknown
  before:    unknown
  /** Who made it. Nobody else can undo it like this. */
  email:     string
  /** What visitors saw at the time. */
  published: unknown
  reference: FieldRef
}

/** One saved change of a content file, by a developer who isn't signed in. */

export interface FileChange {
  path:    string
  after?:  string
  /** Missing when the change made the file. */
  before?: string
}

/** Undo is only offered for the last change of each editor, so these last for a while. */

const MAX_CHANGES = 200

/** These hold whole files, of one developer. */

const MAX_FILE_CHANGES = 20

const draftChanges = createMemory<DraftChange>( MAX_CHANGES )
const fileChanges  = createMemory<FileChange>( MAX_FILE_CHANGES, import.meta.dev ? () => getMemoryFile( 'undo' ) : undefined )

// ---- [ DRAFTS ]

/** Like `updateDraft`, for a change that its editor can undo right after. */

export function updateDraftWithUndo({ id, field, collection }: FieldRef, published: unknown, editor: Editor, change: ( current: unknown ) => unknown, getMark?: () => DraftMark | undefined ) {

  const reference = { id, field, collection }

  let mark: DraftMark | undefined
  let before: unknown

  const value = updateDraft( reference, published, editor, current => {
    mark   = findMark( reference )
    before = structuredClone( current )
    return change( current )
  }, getMark )

  // Someone who asked an assistant looks for its changes under Publish

  if ( editor.assistant )
    return { value }

  const after = toStored( value )

  // Taken back exactly, also where there was nothing before

  const revert = isDeepStrictEqual( before, after ) ? undefined : draftChanges.add({ mark, after, before, reference, published, email: editor.email })

  return { value, revert }

}

/** Remembers that a draft is an assistant's, or it would look like the work of the editor who undoes something. */

function findMark( reference: FieldRef ): DraftMark | undefined {

  const { kept, assistant, editorName, editorEmail } = getStore().drafts.find( reference ) ?? {}

  return assistant ? { kept, assistant, editorName: editorName!, editorEmail: editorEmail! } : undefined

}

/**
 * Takes a change back, unless something is newer.
 *
 * @returns the key to make the change again
 */

export async function undoDraftChange( event: H3Event, key: string, editor: Editor ) {

  const change = draftChanges.take( key )

  if ( !change || change.email !== editor.email )
    throw createConflict()

  const { mark, after, before, reference } = change

  const published = await getPublishedValue( event, reference )

  // Once it is on the site, the history is the place to undo it

  if ( !isDeepStrictEqual( published, change.published ))
    throw createConflict()

  await bringBackUploads( event, findMissingUploads( before, after ), editor )

  return updateDraftWithUndo( reference, published, editor, current => {

    if ( !isDeepStrictEqual( toStored( current ), after ))
      throw createConflict()

    return before

  }, () => mark ).revert

}

/** Reads what visitors see, in the form drafts are compared with. */

async function getPublishedValue( event: H3Event, reference: FieldRef ) {

  if ( reference.field === TEXT_FIELD )
    return ( await findCurrentText( event, reference )).published

  return readStored( await getPublishedDocument( event, reference ), reference.field, getEditableCollection( reference.collection ))

}

/** Values that are undefined get lost in the database. */

function toStored( value: unknown ) {

  return value === undefined ? null : JSON.parse( JSON.stringify( value )) as unknown

}

// ---- [ CONTENT FILES ]

/** @returns the key to undo it with, or undefined when nothing changed */

export function rememberFile( change: FileChange ) {

  return change.before === change.after ? undefined : fileChanges.add( change )

}

/** Finds a change of a file, turned around. */

export function recallFile( key: string ): FileChange {

  const change = fileChanges.take( key )

  if ( !change )
    throw createConflict()

  assertUploadsRemain( change.before, change.after )

  return { path: change.path, after: change.before, before: change.after }

}
