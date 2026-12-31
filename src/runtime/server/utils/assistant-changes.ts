import { getStore } from './store'
import { isMoment } from '../../shared/dates'
import { getEditor } from './session'
import { getVersion } from './text-edits'
import { findBlocks } from './markdown'
import { TEXT_FIELD } from './published'
import { isError, createError } from 'h3'
import { createConflict } from './lists'
import { describeEntries } from './assistant-fields'
import { saveFieldDraft } from './field-drafts'
import { findCurrentText } from './texts'
import { findBuiltDocument } from './document'
import { updateDraftWithUndo } from './undo'
import { loadSite, isMarkdown } from './site-content'
import { readDocument, writeDocument } from './text-changes'
import { MAX_CHANGES, noteCall, assertRoom } from './assistant-limits'

import type { Editor } from './session'
import type { H3Event } from 'h3'
import type { FieldKind, FieldValue } from '../../types'
import type { Document, LoadedCollection } from './site-content'

/** One change that an assistant asks for. */

interface AssistantChange {
  id:         string
  field:      string
  value:      FieldValue | null
  /** Shows that it knows what is there now. */
  version:    string
  collection: string
}

interface Problem {
  id:         unknown
  field:      unknown
  message:    string
  collection: unknown
}

/** Only someone who sees the picture can choose it, and a file has to come from somewhere. */

const LOCKED_KINDS: FieldKind[] = [ 'file', 'list', 'image' ]

const MAX_LENGTH = 100_000

const CHANGED = 'This changed since you read it, or the `version` is wrong. Read it again first.'

/** @returns something that changes with a value, and that is short enough to send back */

export function getValueVersion( value: unknown ) {

  return getVersion( JSON.stringify( value ?? null ))

}

/**
 * Saves what an assistant changed, as drafts. One that can't be saved doesn't stop the others.
 *
 * Everything goes through the same checks as what an editor writes.
 */

export async function changeContent( event: H3Event, changes: unknown ) {

  const editor = getEditor( event )

  // Never without the mark, or its changes would look like those of a person

  if ( !editor?.assistant )
    throw createError({ statusCode: 401, message: 'Connect again to change something.' })

  if ( !Array.isArray( changes ) || !changes.length || changes.length > MAX_CHANGES )
    throw createError({ statusCode: 400, message: `Send 1 to ${MAX_CHANGES} changes at once.` })

  noteCall( editor.email )

  // Loaded once, as many changes are often about the same pages. What is saved is compared with the newest anyway.

  const load     = createLoader( event )
  const problems = [] as Problem[]
  const saved    = [] as { id: string, field: string, version?: string, collection: string }[]

  // One after the other, as two of them can be in the same list

  for ( const change of changes as unknown[] ) {

    // Visitors who are waiting come first

    await new Promise( done => setImmediate( done ))

    try {

      assertAssistantChange( change )
      assertRoom( editor.email, change )

      const { id, field, collection } = change

      saved.push({ id, field, collection, version: await save( event, change, editor, load ) })

    }
    catch ( error ) {

      problems.push( describeProblem( change, error ))

    }

  }

  // No browser holds these changes, so they are sent on at once when drafts are on GitHub. The ones that someone else
  // changed in this very moment stay behind, and theirs stay.

  const lost = ( await getStore().save({ email: editor.email })).map(({ mine }) => mine )

  const isLost = ( item: { id: string, field: string, collection: string }) => lost.some( draft => draft.id === item.id && draft.collection === item.collection && ( item.field === draft.field || item.field.startsWith( `${draft.field}.` )))

  return {
    saved:    saved.filter( item => !isLost( item )),
    problems: [ ...problems, ...saved.filter( isLost ).map(({ id, field, collection }) => ({ id, field, collection, message: CHANGED })) ],
    note:     'What is saved is a draft. Visitors see it after an editor publishes it.'
  }

}

function assertAssistantChange( change: unknown ): asserts change is AssistantChange {

  const { id, field, value, version, collection } = ( change ?? {}) as Record<string, unknown>

  if ([ id, field, version, collection ].some( item => typeof item !== 'string' ))
    throw createError({ statusCode: 400, message: 'Every change needs an `id`, a `collection`, a `field` and a `version`, as you read them.' })

  if ( value !== null && ![ 'string', 'number', 'boolean' ].includes( typeof value ))
    throw createError({ statusCode: 400, message: 'The `value` has to be a text, a number, true or false, or null to empty the field.' })

  if ( typeof value === 'string' && value.length > MAX_LENGTH )
    throw createError({ statusCode: 422, message: 'This text is too long.' })

}

function describeProblem( change: unknown, error: unknown ): Problem {

  const { id, field, collection } = ( change ?? {}) as Partial<AssistantChange>
  const { message }               = error as Error

  // Anything that wasn't written for people may say something about the server

  if ( !isError( error ))
    console.error( `[alchemy] An assistant couldn't change something: ${message}` )

  const reason = message === createConflict().message ? CHANGED : message

  return { id, field, collection, message: isError( error ) ? reason : 'That didn\'t work. Try again in a moment.' }

}

// ---- [ SAVING ]

/** @returns the version of what is there from now on. Missing when that is the text of the main language again. */

async function save( event: H3Event, change: AssistantChange, editor: Editor, load: Loader ) {

  const { source, document } = await findContent( change, load )

  if ( change.field === TEXT_FIELD && isMarkdown( source.collection ))
    return saveText( event, change, editor )

  const entry = describeEntries( source, document ).find( item => item.field === change.field )

  if ( !entry )
    throw createError({ statusCode: 404, message: 'There is no such field. Use one that `read_content` shows.' })

  const { value: shown, definition, isOwn } = entry

  if ( LOCKED_KINDS.includes( definition.kind ))
    throw createError({ statusCode: 403, message: 'Pictures, files and the items of a list are up to the editors.' })

  if ( change.version !== getValueVersion( shown ))
    throw createError({ statusCode: 409, message: CHANGED })

  if ( definition.kind === 'markdown' )
    return saveText( event, change, editor )

  if ( definition.kind === 'datetime' && !definition.isAsWritten && typeof change.value === 'string' && isMoment( change.value ))
    await assertTimeZone( event )

  const { id, field, value, collection } = change

  const stored = await saveFieldDraft( event, { id, field, value, collection, previous: isOwn ? ( shown ?? null ) as FieldValue | null : null }, editor )

  return stored.value === null ? undefined : getValueVersion( stored.value )

}

type Loader = ( collection: string ) => Promise<LoadedCollection[]>

/** Loads collections, each only once. */

export function createLoader( event: H3Event ): Loader {

  const known = new Map<string, Promise<LoadedCollection[]>>()

  return collection => {

    const loaded = known.get( collection ) ?? loadSite( event, collection )

    known.set( collection, loaded )

    return loaded

  }

}

/** Finds one document as the editor sees it, or refuses. */

export async function findContent({ id, collection }: { id: unknown, collection: unknown }, load: Loader ): Promise<{ source: LoadedCollection, document: Document }> {

  for ( const source of await load( String( collection ))) {

    const document = source.documents.find( item => item.$alchemy!.id === id )

    if ( document )
      return { source, document }

  }

  throw createError({ statusCode: 404, message: 'There is no such content. Use `list_content` to see what there is.' })

}

/**
 * Saves Markdown. It is taken apart first and written again from what is allowed, so it can't bring in HTML, components
 * or links that run something.
 */

async function saveText( event: H3Event, { id, field, value, version, collection }: AssistantChange, editor: Editor ) {

  if ( value !== null && typeof value !== 'string' )
    throw createError({ statusCode: 400, message: 'This needs a text, or null to empty it.' })

  const reference = { id, field, collection }

  await findBuiltDocument( event, reference )

  const { text, stored, published } = await findCurrentText( event, reference )

  if ( field === TEXT_FIELD && version !== getValueVersion( text ))
    throw createError({ statusCode: 409, message: CHANGED })

  const next = writeMarkdown( value ?? '', text, field !== TEXT_FIELD )

  if ( next === text )
    return getValueVersion( text )

  if ( field === TEXT_FIELD )
    updateDraftWithUndo( reference, published, editor, () => next )
  else
    await saveFieldDraft( event, { ...reference, value: next, previous: stored }, editor )

  return next.trim() ? getValueVersion( next ) : undefined

}

function writeMarkdown( input: string, before: string, isSimple: boolean ) {

  const { blocks, isRead } = read( input )

  if ( !isRead )
    throw createError({ statusCode: 422, message: 'This isn\'t Markdown that the site can read.' })

  const known = new Set( findBlocks( before ).map( block => block.key ))

  if ( blocks.some( block => !block.content && !known.has( block.key )))
    throw createError({ statusCode: 422, message: 'The text can have paragraphs, headings, lists, quotes, code, links and pictures of the site. Leave everything else, such as HTML, tables and components, exactly as it was.' })

  const text = writeDocument( readDocument( blocks ), before, isSimple )

  // Only a file ends with an empty line

  return before.trim() ? text : text.trimEnd()

}

/** Some texts, such as an open `{{`, stop the parser. */

function read( text: string ) {

  try {

    return { blocks: findBlocks( text ), isRead: true }

  }
  catch {

    return { blocks: [], isRead: false }

  }

}

/** Without one, nobody can tell what time an editor would see. */

async function assertTimeZone( event: H3Event ) {

  const zones = ( await loadSite( event )).flatMap( source => source.documents.flatMap( document => describeEntries( source, document ).filter( item => item.definition.kind === 'timezone' )))

  if ( zones.length && zones.every( item => !item.value ))
    throw createError({ statusCode: 409, message: 'The site has no time zone yet. Ask the editor which one it should be, and set that first.' })

}
