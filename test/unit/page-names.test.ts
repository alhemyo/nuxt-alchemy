import { z } from 'zod'
import { tmpdir } from 'node:os'
import { getContext } from 'unctx'
import { join, dirname } from 'node:path'
import { createPageFiles } from '../../src/page-files'
import { addSeoFields, getFieldRules } from '../../src/schema'
import { defineAlchemyConfig } from '../../src/runtime/config/define'
import { getFieldDefinitions } from '../../src/runtime/server/utils/definitions'
import { it, expect, describe, afterEach, beforeEach } from 'vitest'
import { findPageNames, readPageNames } from '../../src/runtime/config/page-names'
import { rmSync, mkdirSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'

import type { EditableCollection } from '../../src/runtime/types'

let root = ''

const write = ( name: string, text: string ) => {
  mkdirSync( dirname( join( root, name )), { recursive: true })
  writeFileSync( join( root, name ), text )
}

beforeEach(() => { root = mkdtempSync( join( tmpdir(), 'alchemy-pages-' )) })
afterEach(() => rmSync( root, { recursive: true, force: true }))

describe( 'the pages of a site', () => {
  it( 'are the ones its code names, however that is written', () => {
    expect( readPageNames( 'const { page } = await useAlchemyPage( \'home\' )\nuseAlchemyPage("about", { path })\nuseAlchemyPage(\n  `help`\n)' )).toEqual([ 'home', 'about', 'help' ])
  })
  it( 'are not found in comments, variables or other functions', () => {
    expect( readPageNames( '// useAlchemyPage( \'a\' )\n/* useAlchemyPage( \'b\' ) */\n<!-- useAlchemyPage( \'c\' ) -->\nuseAlchemyPage( name )\nmyuseAlchemyPage( \'d\' )' )).toEqual([])
  })
  it( 'come from all source files once, but not from packages or the server', () => {
    for ( const name of [ 'pages/index.vue', 'pages/copy.vue', 'node_modules/x/a.vue', 'server/a.ts', '.nuxt/a.ts', 'notes.md' ])
      write( name, `useAlchemyPage( '${name.startsWith( 'pages' ) ? 'home' : 'wrong'}' )` )
    write( 'composables/about.ts', 'useAlchemyPage( \'about\' )' )
    expect( findPageNames([ root, join( root, 'missing' ) ])).toEqual([ 'about', 'home' ])
  })
})

describe( 'a new page', () => {
  it( 'keeps what only Alchemy knows about its fields, also from an installed package', () => {
    // Nuxt Content sets this up when it starts. What it makes of a schema has no place for `editor`.

    const schemas = getContext<Record<string, unknown>>( '@nuxt/content:validators-context' ).use()
    schemas.zod4  = { toJSONSchema: () => ({ definitions: { __SCHEMA__: { type: 'object', required: [], properties: { text: { type: 'string' } } } } }) }

    const { collections } = defineAlchemyConfig({ pages: { home: z.object({ text: z.string().meta({ title: 'Story', editor: 'markdown' }) }) } })
    const [ text ]        = getFieldDefinitions( getFieldRules( 'home', collections.home as never, () => undefined ))
    expect( text ).toMatchObject({ kind: 'markdown', field: 'text', label: 'Story' })
  })
  const describePage = ( include: string, others: Partial<EditableCollection> = {}) => ({ isPage: true, sources: [{ folder: 'content', include }], ...others }) as unknown as EditableCollection
  it( 'gets a file, which is never written again', () => {
    write( 'content/home.yml', 'title: Mine\n' )
    const pages = [ describePage( 'home.yml' ), describePage( 'en/about.yml' ), describePage( 'mk/about.yml', { main: 'about' }), describePage( 'news/*.yml' ), describePage( 'site.yml', { isPage: false }) ]
    expect( createPageFiles( root, pages )).toEqual([ 'content/en/about.yml' ])
    expect( createPageFiles( root, pages )).toEqual([])
    expect( readFileSync( join( root, 'content/home.yml' ), 'utf8' )).toBe( 'title: Mine\n' )
    expect( existsSync( join( root, 'content/mk/about.yml' ))).toBe( false )
  })
  it( 'has a picture, title and description for search engines, also beside its own', () => {
    const names = ( properties: object ) => getFieldDefinitions( addSeoFields({ type: 'object', properties } as never )).map( item => [ item.field, item.kind, item.canRemove ])
    expect( names({})).toEqual([ [ 'seo.image', 'image', true ], [ 'seo.title', 'text', true ], [ 'seo.description', 'textarea', true ] ])
    expect( names({ seo: { type: 'object', properties: { keywords: { type: 'string' } } } }).map(([ field ]) => field )).toEqual([ 'seo.image', 'seo.title', 'seo.description', 'seo.keywords' ])
  })
})
