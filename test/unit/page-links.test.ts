import { z } from 'zod'
import { collections } from './collections.fixture'
import { getFieldRules } from '../../src/schema'
import { getSlug, getMovedId } from '../../src/runtime/server/utils/page-ids'
import { noteOldAddress, readOldAddresses, removeOldAddresses } from '../../src/runtime/server/utils/old-addresses'
import { it, vi, expect, describe, beforeAll } from 'vitest'
import { writeFileLinks, writeTextLinks, createLinkWriter } from '../../src/runtime/server/utils/page-links'

import type { EditableCollection } from '../../src/runtime/types'

vi.mock( '#alchemy/collections', () => import( './collections.fixture' ))
vi.mock( '#alchemy/images', () => import( './images.fixture' ))
vi.mock( '#imports', () => import( './imports.fixture' ))

const link   = () => z.string().optional().meta({ editor: 'link' })
const schema = getFieldRules( 'home', { originalSchema: z.object({ title: z.string(), more: link(), text: z.string().meta({ editor: 'markdown' }), links: z.array( z.object({ id: z.string(), to: link() })) }) } as never, () => {})

beforeAll(() => { collections.push({ name: 'home', locale: 'en', schema, sources: [] }, { name: 'home_mk', locale: 'mk', schema, sources: [] }) })

const write = ( address: string ) => createLinkWriter([{ to: 'stove', path: '/news/oven' }, { to: 'nov', path: '/news/стар' }])( address )

describe( 'links to a page that moves', () => {
  it( 'keep their language, and what comes after the address', () => {
    expect([ '/news/oven', '/mk/news/oven', '/news/oven/', '/news/oven?a=/news/oven#b' ].map( write )).toEqual([ '/news/stove', '/mk/news/stove', '/news/stove/', '/news/stove?a=/news/oven#b' ])
    expect([ '/news/стар', '/news/%D1%81%D1%82%D0%B0%D1%80' ].map( write )).toEqual([ '/news/nov', '/news/nov' ])
  })
  it( 'are the only ones that change', () => {
    for ( const address of [ '/', '/news', '/news/oven-two', '/news/oven/more', '/de/news/oven', 'https://example.com/news/oven', '/news/%', '#news/oven', '' ])
      expect( write( address )).toBe( address )
  })
  it( 'change in a text, but not in code or in words', () => {
    const text = '[a](/news/oven) [b](</news/oven> "Oven") [c]\n\n::card{to="/news/oven"}\n::\n\n[c]: /news/oven#x\n'
    expect( writeTextLinks( text, write )).toBe( text.replaceAll( '/news/oven', '/news/stove' ))
    const code = 'Go to /news/oven\n\n`[a](/news/oven)`\n\n```md\n[a](/news/oven)\n```\n'
    expect( writeTextLinks( code, write )).toBe( code )
  })
  it( 'change in a file, which stays as it is written', () => {
    const file = '# Top\ntitle: /news/oven\nmore: "/news/oven" # shop\ntext: See [it](/news/oven)\nlinks:\n  - id: a\n    to: /mk/news/oven\n  - id: b\n    to: /about\n'
    const next = writeFileLinks( 'home.yml', file, collections.find( item => item.name === 'home' ) as EditableCollection, write )
    expect( next ).toContain( '# Top\ntitle: /news/oven\n' )
    expect( next ).toMatch( /more: "?\/news\/stove"? # shop\ntext: See \[it\]\(\/news\/stove\)/ )
    expect( next ).toContain( '  - id: a\n    to: /mk/news/stove\n  - id: b\n    to: /about\n' )
  })
})

describe( 'old addresses', () => {
  const page = '---\n# Big day\ntitle: New oven\n---\n\nHello\n'
  it( 'are noted in the file, and go when the page comes back', () => {
    const once  = noteOldAddress( 'news/news/a.md', page, 'b' )!
    const twice = noteOldAddress( 'news/news/b.md', once, 'c' )!
    expect( once ).toBe( page.replace( 'oven\n', 'oven\noldAddresses:\n  - a\n' ))
    expect( readOldAddresses( 'news/news/c.md', twice )).toEqual([ 'a', 'b' ])
    expect( readOldAddresses( 'news/news/a.md', noteOldAddress( 'news/news/c.md', twice, 'a' )! )).toEqual([ 'b', 'c' ])
    expect( removeOldAddresses( 'news/news/c.md', twice )).toBe( page )
    expect( noteOldAddress( 'news/news/a.md', 'Hello\n', 'b' )).toBe( '---\noldAddresses:\n  - a\n---\n\nHello\n' )
  })
  it( 'may be written by hand', () => {
    for ( const [ written, slugs ] of [[ 'a', [ 'a' ]], [ '[ 2026, b ]', [ '2026', 'b' ]], [ '', []]] as const )
      expect( readOldAddresses( 'news/news/x.md', `---\noldAddresses: ${written}\n---\n` )).toEqual( slugs )
  })
  it( 'keep the folder of a page, and its place in the order', () => {
    expect( getMovedId( 'news/news/2026/3.oven.md', 'stove' )).toBe( 'news/news/2026/3.stove.md' )
    expect( getSlug( 'news/news/3.oven.md' )).toBe( 'oven' )
  })
})
