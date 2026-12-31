import { hasWords } from '../../shared/definitions'
import { findTodo } from './todo'
import { findOnSite } from './find'
import { isError, createError } from 'h3'
import { MAX_CHANGES } from './assistant-limits'
import { describeEntries } from './assistant-fields'
import { READING, DRAFTING } from './assistants'
import { createLoader, findContent, changeContent, getValueVersion } from './assistant-changes'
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
  /** What the editor has to allow for it. */
  scope:       string
  annotations: { readOnlyHint: boolean, openWorldHint: false, destructiveHint: false }
  description: string
  inputSchema: object
}

/** An assistant reads a long answer slowly, and some of them cut it off. */

const PAGE_SIZE = 100

/** For everything that changes nothing, so an assistant may do it without asking first. */

const reading = { scope: READING, annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false } } as const

const START = { type: 'integer', minimum: 0, description: 'Where to go on, from `next` of the answer before.' }

/** Everything an assistant can do. In a fixed order, as they remember the list. */

export const TOOLS: Tool[] = [
  {
    ...reading,
    name:        'list_content',
    title:       'List content',
    description: 'Lists all content of the website: its pages, and settings that are the same on every page. Each language of a page is listed on its own.',
    inputSchema: describeInput({ start: START }),
    run:         listContent
  },
  {
    ...reading,
    name:        'read_content',
    title:       'Read content',
    description: 'Reads one page or one group of settings, in one language: its fields, and its Markdown text if it has one. A field with `isTranslated: false` has no text in this language yet, and shows the main one. One with `isFromText` was taken from the text, as nobody wrote it. To change something, send its `version` along.',
    inputSchema: describeInput({
      id:         { type: 'string', description: 'The `id` from a list.' },
      collection: { type: 'string', description: 'The `collection` from the same entry.' }
    }, [ 'id', 'collection' ]),
    run:         readContent
  },
  {
    ...reading,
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
    ...reading,
    name:        'list_tasks',
    title:       'List what is left to do',
    description: 'Lists what is still missing on the website: texts to fill in or to translate, pictures without a description, and links to pages that visitors can\'t open.',
    inputSchema: describeInput({ start: START }),
    run:         listTasks
  },
  {
    scope:       DRAFTING,
    annotations: { readOnlyHint: false, openWorldHint: false, destructiveHint: false },
    name:        'change_content',
    title:       'Change content, as drafts',
    description: `Changes fields and Markdown texts, up to ${MAX_CHANGES} at once, also to translate them. Everything becomes a draft: visitors see nothing of it until an editor publishes it, and it can be undone there. Read the content first. The answer lists what was saved, and why anything wasn't. Pictures, files, addresses, and adding or deleting pages and items of lists are up to the editors.`,
    inputSchema: describeInput({
      changes: {
        type:     'array',
        minItems: 1,
        maxItems: MAX_CHANGES,
        items:    describeInput({
          id:         { type: 'string', description: 'The `id` of the page or settings, in the language to change.' },
          collection: { type: 'string', description: 'The `collection` from the same entry.' },
          field:      { type: 'string', description: 'The `field` as `read_content` shows it, or `body` for the Markdown text of a page.' },
          value:      { type: [ 'string', 'number', 'boolean', 'null' ], description: 'The whole new value. null empties the field. A Markdown text is replaced as a whole, so repeat the parts that stay.' },
          version:    { type: 'string', description: 'The `version` of the field, or `textVersion` for the Markdown text, as you read it.' }
        }, [ 'id', 'collection', 'field', 'value', 'version' ])
      }
    }, [ 'changes' ]),
    run:         ( event, { changes }) => changeContent( event, changes )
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

    const { message } = error as Error

    // Anything that wasn't written for people may say something about the server

    if ( !isError( error ))
      console.error( `[alchemy] An assistant couldn't use "${tool.name}": ${message}` )

    return { content: [{ type: 'text', text: isError( error ) ? message : 'That didn\'t work. Try again in a moment.' }], isError: true }

  }

}

// ---- [ TOOLS ]

async function listContent( event: H3Event, { start }: Values ) {

  const loaded = await loadSite( event )

  return cut( loaded.flatMap( source => source.documents.map( document => describe( describePage( event, source, document )))), start )

}

async function readContent( event: H3Event, { id, collection }: Values ) {

  const { source, document } = await findContent({ id, collection }, createLoader( event ))

  const text = await findPageText( event, source, document )

  return {
    ...describe( describePage( event, source, document )),
    fields: describeFields( source, document ),
    ...text && { text: text.text, textVersion: getValueVersion( text.text ), ...!text.isOwn && { isTextTranslated: false } }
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

function describeFields( source: LoadedCollection, document: Document ) {

  return describeEntries( source, document ).map(({ field, value, isOwn, definition, isGenerated }) => ({
    field,
    label:   definition.label,
    kind:    definition.kind,
    value:   value ?? null,
    version: getValueVersion( value ),
    options: definition.options,
    ...isGenerated && { isFromText: true },
    ...!isOwn && !isGenerated && hasWords( definition ) && { isTranslated: false }
  }))

}
