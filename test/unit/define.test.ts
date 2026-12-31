import { z } from 'zod'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { getContext } from 'unctx'
import { defineCollection } from '@nuxt/content'
import { defineAlchemyConfig } from '../../src/runtime/config/define'
import { findLocales, findSiteLocales } from '../../src/runtime/config/locales'
import { rmSync, mkdirSync, mkdtempSync } from 'node:fs'
import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { Nuxt } from '@nuxt/schema'

let root = ''
let nuxt = {} as Nuxt

vi.mock( '@nuxt/kit', async original => ({ ...await original<object>(), tryUseNuxt: () => nuxt }))

const getNuxt   = ( options: object ) => ({ options: { rootDir: root, _layers: [], ...options } }) as unknown as Nuxt
const makeDirs  = ( ...names: string[] ) => names.forEach( name => mkdirSync( join( root, 'content', name ), { recursive: true }))
const useSite   = ( ...locales: string[] ) => { nuxt = getNuxt({ i18n: { locales, defaultLocale: locales[0] } }) }
const describeAll = ( config: Parameters<typeof defineAlchemyConfig>[0] ) => Object.fromEntries( Object.entries( defineAlchemyConfig( config ).collections ).filter(([ name ]) => name !== 'site' ).map(([ name, { source, extendedSchema } ]) => {
  const { include, prefix, exclude } = source![0]!
  return [ name, { include, ...include.includes( '*' ) && { prefix }, ...exclude?.length && { exclude }, hasSeo: 'seo' in extendedSchema.definitions.__SCHEMA__!.properties } ]
}))

beforeEach(() => {
  root = mkdtempSync( join( tmpdir(), 'alchemy-define-' ))
  const schemas = getContext<Record<string, unknown>>( '@nuxt/content:validators-context' ).use()
  schemas.zod4  = { toJSONSchema: () => ({ definitions: { __SCHEMA__: { type: 'object', required: [], properties: { text: { type: 'string' } } } } }) }
  makeDirs( '' )
})

afterEach(() => rmSync( root, { recursive: true, force: true }))

describe( 'the languages of the content', () => {
  const i18n = { defaultLocale: 'mk', locales: [ { code: 'en' }, { code: 'mk' }, { code: 'en' } ] }
  it( 'are those of the site, the default one first', () => {
    expect( findLocales( getNuxt({ i18n }))).toEqual([ 'mk', 'en' ])
    expect( findLocales( getNuxt({ i18n: { locales: [ 'en', 'mk' ] } }))).toEqual([ 'en', 'mk' ])
    expect( findLocales( getNuxt({ modules: [ '@nuxt/content', [ '@nuxtjs/i18n', i18n ] ] }))).toEqual([ 'mk', 'en' ])
    expect( findLocales( getNuxt({}))).toEqual([])
  })
  it( 'are others when the project says so, also none', () => {
    expect( findLocales( getNuxt({ i18n, alchemy: { locales: [ 'en' ] } }))).toEqual([ 'en' ])
    expect( findLocales( getNuxt({ i18n, modules: [ [ 'nuxt-alchemy', { locales: [] } ] ] }))).toEqual([])
    expect( findLocales( getNuxt({ i18n }), [ 'en' ])).toEqual([ 'en' ])
    expect( findSiteLocales( getNuxt({ i18n, alchemy: { locales: [ 'sq' ] } }))).toEqual([ 'mk', 'en' ])
  })
})

describe( 'content that is described once', () => {
  const schema = z.object({ text: z.string() })
  it( 'has files for every language, and only pages have a place for search engines', () => {
    useSite( 'en', 'pt-BR' )
    expect( describeAll({ pages: { howItWorks: schema, news: { schema, source: 'news/*.md' }, story: { source: 'story.md' } }, texts: { banner: schema } })).toEqual({
      howItWorks:       { include: 'how-it-works.yml', hasSeo: true },
      howItWorks_pt_BR: { include: 'pt-BR/how-it-works.yml', hasSeo: true },
      news:             { include: 'news/*.md', prefix: '/news', hasSeo: true },
      news_pt_BR:       { include: 'pt-BR/news/*.md', prefix: '/news', hasSeo: true },
      story:            { include: 'story.md', hasSeo: true },
      story_pt_BR:      { include: 'pt-BR/story.md', hasSeo: true },
      banner:           { include: 'banner.yml', hasSeo: false },
      banner_pt_BR:     { include: 'pt-BR/banner.yml', hasSeo: false }
    })
  })
  it( 'stays where it is when the main language has a folder, or gets one', () => {
    useSite( 'en', 'mk' )
    makeDirs( 'en/news', 'pages' )
    expect( describeAll({ pages: { news: { source: 'news/*.md' }, legal: { source: 'pages/**/*.md', prefix: '/' } } })).toMatchObject({
      news_en:  { include: 'en/news/*.md', prefix: '/news' },
      news_mk:  { include: 'mk/news/*.md', prefix: '/news' },
      legal:    { include: 'pages/**/*.md', prefix: '/' },
      legal_mk: { include: 'mk/pages/**/*.md', prefix: '/' }
    })
  })
  it( 'doesn\'t mix the languages when the pages have no folder', () => {
    useSite( 'en', 'mk' )
    expect( describeAll({ pages: { pages: { source: '**/*.md' } } })).toMatchObject({
      pages:    { include: '**/*.md', prefix: '/', exclude: [ 'en/**', 'mk/**' ] },
      pages_mk: { include: 'mk/**/*.md', prefix: '/' }
    })
  })
  it( 'has nothing for languages on a site with one, or none', () => {
    useSite( 'en' )
    expect( Object.keys( describeAll({ pages: { home: schema, news: { source: 'news/*.md' } } }))).toEqual([ 'home', 'news' ])
    nuxt = getNuxt({})
    expect( Object.keys( describeAll({ pages: { home: schema, news: { source: 'news/*.md' } } }))).toEqual([ 'home', 'news' ])
  })
  it( 'has one place, and Markdown files', () => {
    useSite( 'en', 'mk' )
    const own = defineCollection({ type: 'data', source: 'mk/home.yml', schema })
    expect(() => defineAlchemyConfig({ pages: { home: schema }, collections: { home_mk: own } })).toThrow( '"home" is in `pages` and in `collections`' )
    expect(() => defineAlchemyConfig({ pages: { home: schema }, texts: { home: schema } })).toThrow( '`pages` and in `texts`' )
    expect(() => defineAlchemyConfig({ pages: { news: { source: 'news/*.yml' } } })).toThrow( 'Use Markdown files' )
  })
})

describe( 'the place of the time zone', () => {
  const schema  = z.object({ text: z.string() })
  const shared  = ( source: string ) => defineCollection({ type: 'data', source, schema })
  const getZone = ( config: Parameters<typeof defineAlchemyConfig>[0] ) => Object.entries( defineAlchemyConfig( config ).collections ).filter(([ , item ]) => 'timeZone' in item.extendedSchema.definitions.__SCHEMA__!.properties ).map(([ name, item ]) => [ name, item.source![0]!.include, item.fields.timeZone ])
  it( 'is in the settings of the project', () => {
    nuxt = getNuxt({ alchemy: { settings: [ 'office', 'shop' ] }, i18n: { locales: [ 'en', 'mk' ], defaultLocale: 'en' } })
    expect( getZone({ texts: { office: schema }, collections: { shop: shared( 'shop.yml' ) } })).toEqual([[ 'shop', 'shop.yml', 'string' ]])
  })
  it( 'is made when there are none, away from everything else', () => {
    useSite( 'en', 'mk' )
    expect( getZone({ pages: { home: schema } })).toEqual([[ 'site', 'site.yml', 'string' ]])
    expect( getZone({ texts: { site: schema } })).toEqual([[ 'siteSettings', 'site-settings.yml', 'string' ]])
    expect( getZone({ collections: { shop: shared( 'site.yml' ) } })).toEqual([[ 'siteSettings', 'site-settings.yml', 'string' ]])
  })
})
