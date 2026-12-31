import { hasWords } from '../../shared/definitions'
import { findTodo } from './todo'
import { findOnSite } from './find'
import { findEntries } from './entries'
import { createError } from 'h3'
import { getFieldDefinitions } from './definitions'
import { getOriginal, isUntranslated } from '../../shared/translation'
import { MIN_WORDS, MAX_WORDS } from '../../shared/words'
import { loadSite, describePage, findPageText } from './site-content'

import type { H3Event } from 'h3'
import type { ContentPage } from '../../types'
import type { Document, LoadedCollection } from './site-content'

type Values = Record<string, unknown>

/** Something that an assistant can ask the site to do. */

interface Tool {
  run:         ( event: H3Event, values: Values ) => Promise<object>
  name:        string
  title:       string
  annotations: { readOnlyHint: true, openWorldHint: false }
  description: string
  inputSchema: object
}

/** An assistant reads a long answer slowly, and some of them cut it off. */

const PAGE_SIZE = 100

/** Nothing here changes anything, so an assistant may do it without asking first. */

const annotations = { readOnlyHint: true, openWorldHint: false } as const

const START = { type: 'integer', minimum: 0, description: 'Where to go on, from `next` of the answer before.' }

/** Everything an assistant can do. In a fixed order, as they remember the list. */

export const TOOLS: Tool[] = [
  {
    annotations,
    name:        'list_content',
    title:       'List content',
    description: 'Lists all content of the website: its pages, and settings that are the same on every page. Each language of a page is listed on its own.',
    inputSchema: describeInput({ start: START }),
    run:         listContent
  },
  {
    annotations,
    name:        'read_content',
    title:       'Read content',
    description: 'Reads one page or one group of settings, in one language: its fields, and its Markdown text if it has one. A field with `isTranslated: false` has no text in this language yet, and shows the main one.',
    inputSchema: describeInput({
      id:         { type: 'string', description: 'The `id` from a list.' },
      collection: { type: 'string', description: 'The `collection` from the same entry.' }
    }, [ 'id', 'collection' ]),
    run:         readContent
  },
  {
    annotations,
    name:        'find_words',
    title:       'Find words',
    description: 'Finds words everywhere on the website, in all languages. Capitals don\'t matter.',
    inputSchema: describeInput({
      start: START,
      words: { type: 'string', minLength: MIN_WORDS, maxLength: MAX_WORDS, description: 'Words that stand next to each other.' }
    }, [ 'words' ]),
    run:         findWords
  },
  {
    annotations,
    name:        'list_tasks',
    title:       'List what is left to do',
    description: 'Lists what is still missing on the website: texts to fill in or to translate, pictures without a description, and links to pages that visitors can\'t open.',
    inputSchema: describeInput({ start: START }),
    run:         listTasks
  }
]

function describeInput( properties: object, required: string[] = []) {

  return { type: 'object', required, properties, additionalProperties: false }

}

/** Runs a tool. When that goes wrong, the assistant gets to know what to do differently. */

export async function runTool( event: H3Event, tool: Tool, values: unknown ) {

  try {

    const result = await tool.run( event, ( values ?? {}) as Values )

    return { content: [{ type: 'text', text: JSON.stringify( result ) }], isError: false }

  }
  catch ( error ) {

    const { message, statusCode } = error as { message: string, statusCode?: number }

    // Anything unexpected may say something about the server

    if ( !statusCode )
      console.error( `[alchemy] An assistant couldn't use "${tool.name}": ${message}` )

    return { content: [{ type: 'text', text: statusCode ? message : 'That didn\'t work. Try again in a moment.' }], isError: true }

  }

}

// ---- [ TOOLS ]

async function listContent( event: H3Event, { start }: Values ) {

  const loaded = await loadSite( event )

  return cut( loaded.flatMap( source => source.documents.map( document => describe( describePage( event, source, document )))), start )

}

async function readContent( event: H3Event, { id, collection }: Values ) {

  const loaded   = await loadSite( event, String( collection ))
  const found    = loaded.flatMap( source => source.documents.map( document => ({ source, document })))
  const { source, document } = found.find( item => item.document.$alchemy!.id === id ) ?? {}

  if ( !source || !document )
    throw createError({ statusCode: 404, message: 'There is no such content. Use `list_content` to see what there is.' })

  const text = await findPageText( event, source, document )

  return {
    ...describe( describePage( event, source, document )),
    fields: describeFields( source, document ),
    ...text && { text: text.text, ...!text.isOwn && { isTextTranslated: false } }
  }

}

async function findWords( event: H3Event, { words, start }: Values ) {

  if ( typeof words !== 'string' || words.trim().length < MIN_WORDS || words.length > MAX_WORDS )
    throw createError({ statusCode: 400, message: `Search for ${MIN_WORDS} to ${MAX_WORDS} characters.` })

  const pages = await findOnSite( event, words )

  return cut( pages.map( page => ({
    ...describe( page ),
    places: page.places.map(({ field, after, words, before, address }) => ({ field, text: address ?? `${before}${words}${after}` }))
  })), start )

}

async function listTasks( event: H3Event, { start }: Values ) {

  const pages = await findTodo( event )

  return cut( pages.map( page => ({
    ...describe( page ),
    tasks: page.tasks.map(({ kind, image, quote, state, fields }) => ({ kind, image, quote, state, fields }))
  })), start )

}

/** Gives a part of a long list, and says where the next one starts. */

function cut<T>( items: T[], start: unknown ) {

  const first = typeof start === 'number' && start > 0 ? Math.floor( start ) : 0
  const next  = first + PAGE_SIZE

  return { items: items.slice( first, next ), total: items.length, ...next < items.length && { next } }

}

// ---- [ DESCRIBING ]

/** Names what an assistant gets to know, one by one, so nothing else about a page can slip in. */

function describe({ id, name, path, title, locale, isHidden, isShared, collection }: ContentPage ) {

  return {
    id,
    collection,
    name,
    path,
    title,
    language: locale,
    ...isHidden && { isHidden },
    ...isShared && { isSetting: true }
  }

}

function describeFields({ collection }: LoadedCollection, document: Document ) {

  const { generated = [] } = document.$alchemy!

  const definitions = getFieldDefinitions( collection.schema )

  // The items of a list follow with their own fields, so only an empty one has to be mentioned

  const empty = definitions
    .filter( item => item.kind === 'list' && !findEntries( document, [ item ]).length )
    .map( definition => ({ definition, value: [] as unknown, field: definition.field }))

  return [ ...findEntries( document, definitions ), ...empty ]
    .filter(({ field }) => !generated.includes( field ))
    .map(({ field, value, definition }) => ({
      field,
      label:   definition.label,
      kind:    definition.kind,
      value:   value ?? null,
      options: definition.options,
      ...hasWords( definition ) && isUntranslated( document, field ) && getOriginal( document, field ) !== undefined && { isTranslated: false }
    }))

}
