import { z } from 'zod'
import { summarize } from '../../src/runtime/server/utils/history'
import { cleanMessage } from '../../src/runtime/server/utils/commit-message'
import { collections } from './collections.fixture'
import { getFieldRules } from '../../src/schema'
import { getDocumentId } from '../../src/runtime/server/utils/locations'
import { findDocumentChanges } from '../../src/runtime/server/utils/history-changes'
import { it, vi, expect, describe, beforeAll } from 'vitest'

import type { EditableSource } from '../../src/runtime/types'

vi.mock( '#alchemy/collections', () => import( './collections.fixture' ))
vi.mock( '#alchemy/images', () => import( './images.fixture' ))
vi.mock( '#imports', () => import( './imports.fixture' ))

const source = ( include: string, prefix = '' ) => ({ include, prefix, cwd: '', folder: 'content', exclude: [ 'secret.yml' ] }) as EditableSource

const schema = getFieldRules( 'news', { originalSchema: z.object({ title: z.string(), tags: z.array( z.string()).optional(), price: z.number().optional() }) } as never, () => {})

beforeAll(() => {
  collections.push(
    { name: 'news', group: 'news', locale: 'en', schema, hasPages: true, idPrefix: 'news/', sources: [ source( 'news/*.md', '/news' ) ] },
    { name: 'news_mk', main: 'news', group: 'news', locale: 'mk', schema, hasPages: true, idPrefix: 'news/', sources: [ source( 'mk/news/*.md', '/news' ) ] }
  )
})

describe( 'getDocumentId', () => {
  it( 'follows the source, and leaves out what it doesn\'t take', () => {
    expect( getDocumentId( 'mk/news/a.md', 'news_mk', source( 'mk/news/*.md', '/news' ))).toBe( 'news_mk/news/a.md' )
    expect( getDocumentId( 'mk/home.yml', 'home_mk', source( 'mk/home.yml' ))).toBe( 'home_mk/mk/home.yml' )
    expect( getDocumentId( 'news/a.md', 'news_mk', source( 'mk/news/*.md', '/news' ))).toBeUndefined()
    expect( getDocumentId( 'other.yml', 'home', source( 'home.yml' ))).toBeUndefined()
    expect( getDocumentId( 'secret.yml', 'all', source( '*.yml' ))).toBeUndefined()
  })
})

describe( 'findDocumentChanges', () => {
  const page  = { id: 'news/news/a.md', collection: 'news' }
  const other = { id: 'news_mk/news/a.md', collection: 'news_mk' }
  const text  = '---\ntitle: One\nprice: 3\n---\n\nHello\n'

  it( 'names fields and the text, and ignores how a file is written', () => {
    expect( findDocumentChanges([{ ...page, before: text, after: text.replace( 'One', 'Two' ).replace( 'price: 3\n', '' ).replace( 'Hello', 'Bye' ) }])).toEqual([
      { ...page, field: 'title', base: 'One', value: 'Two' },
      { ...page, field: 'price', base: 3, value: null },
      { ...page, field: 'body', base: '\nHello\n', value: '\nBye\n' }
    ])
    expect( findDocumentChanges([{ ...page, before: text, after: text.replace( 'title: One', '# Note\ntitle: "One"' ) }])).toEqual([])
    expect( findDocumentChanges([{ ...page, before: text, after: '---\ntitle: [\n---\n' }])).toEqual([])
  })
  it( 'sees a page and its translations as one', () => {
    expect( findDocumentChanges([{ ...page, before: text }, { ...other, before: text }])).toEqual([{ ...page, field: '$page', base: null, value: { action: 'delete', sources: { news: text, news_mk: text } } }])
    expect( findDocumentChanges([{ ...page, after: text }, { ...other, after: text }])).toEqual([{ ...page, field: '$page', base: null, value: { action: 'create', source: text } }])
    expect( findDocumentChanges([{ ...other, after: text }]).map( change => change.field )).toEqual([ 'title', 'price', 'body' ])
  })
})

it( 'puts a page with another address together', () => {
  const [ page, other ] = [ { id: 'news/news/a.md', collection: 'news' }, { id: 'news_mk/news/a.md', collection: 'news_mk' } ]
  const [ next, last ]  = [ { ...page, id: 'news/news/b.md' }, { ...other, id: 'news_mk/news/b.md' } ]
  const text  = '---\ntitle: One\n---\n\nHello\n'
  const after = ( slugs: string ) => text.replace( 'title: One', `title: Two\noldAddresses: [ ${slugs} ]` )
  const files = [{ ...page, before: text }, { ...next, after: after( 'c, a' ) }, { ...other, before: text }, { ...last, after: text.replace( 'Hello', 'Bye' ) }]
  expect( findDocumentChanges( files )).toEqual([
    { ...next, field: '$page', base: null, value: { action: 'move', from: 'a', to: 'b' } },
    { ...next, field: 'title', base: 'One', value: 'Two' },
    { ...last, field: 'body', base: '\nHello\n', value: '\nBye\n' }
  ])
  // Without the note, they are two pages
  expect( findDocumentChanges([ files[0]!, { ...next, after: text } ]).map( change => ( change.value as { action: string }).action )).toEqual([ 'delete', 'create' ])
})

it( 'sums up what was published', () => {
  const write = ( ...names: string[] ) => `Update 3 texts and values\n\n${names.map( name => `- ${name} (news/a.md)` ).join( '\n' )}\n\nPublished by Ana`
  expect( summarize( write( 'Hero, title' ))).toBe( 'Hero, title' )
  expect( summarize( write( 'text', 'Add page' ))).toBe( 'Text and New page' )
  expect( summarize( write( 'Price', 'Price', 'Seats', 'Date (last)' ))).toBe( 'Price and 2 more' )
  expect( summarize( 'Update things' )).toBe( 'Update things' )
  expect( summarize( 'Update Price (site/site.yml)\n\n- Price (site/site.yml)\n\nPublished by Ana' )).toBe( 'Price' )
  // What an editor wrote stays as it is
  expect( summarize( 'content: New prices\n\n- Price (site/site.yml)\n\nPublished by Ana' )).toBe( 'New prices' )
  expect( summarize( 'Update prices (summer)\n\n- Price (site/site.yml)\n\nPublished by Ana' )).toBe( 'Update prices (summer)' )
})

it( 'keeps a message from doing anything on GitHub', () => {
  const read = ( message: string ) => cleanMessage( message ).replaceAll( '\u2060', '|' )
  expect( read( ' New prices\n\nPublished by Boris ' )).toBe( 'New prices Published by Boris' )
  expect( read( 'Texts [skip ci]' )).toBe( 'Texts (skip ci)' )
  expect( read( 'Thanks @ana, fixes #12' )).toBe( 'Thanks @|ana, fixes #|12' )
  expect( read( 'Нов леб, info@example.com' )).toBe( 'Нов леб, info@example.com' )
})
