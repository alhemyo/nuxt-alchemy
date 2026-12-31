import { rm, mkdir, readFile, writeFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { startGitHub } from './fake-github'
import { createPhoto } from '../images'
import { googleSettings, signIn } from './browser'
import { buildSite, startSite, createSite, readContent } from './site'
import { it, expect, afterAll, describe, afterEach, beforeAll, beforeEach } from 'vitest'

import type {
  Draft,
  PageInfo,
  SitePage,
  TodoPage,
  PageDetails,
  BlockContent,
  PublishRequest
} from '../../src/runtime/types'

const WINTER = 'news/news/winter.md'
const FRESH  = 'news/news/nov-leb.md'

const files = { fresh: 'site/content/news/nov-leb.md', winter: 'site/content/news/winter.md', winterMk: 'site/content/mk/news/winter.md', oven: 'site/content/news/oven.md' }

let site: Awaited<ReturnType<typeof createSite>>
let newer: Awaited<ReturnType<typeof createSite>>
let server: Awaited<ReturnType<typeof startSite>>
let github: Awaited<ReturnType<typeof startGitHub>>
let original: Record<string, string>
let database: string
let ana: string

type Item = Record<string, unknown> & { title: string }

function send( method: string, path: string, body: object, cookie = ana, origin = server.url ) {
  return fetch( `${server.url}/api/_alchemy/${path}`, { method, body: JSON.stringify( body ), headers: { cookie, origin, 'content-type': 'application/json' } })
}

function load( path: string, cookie = '' ) {
  return fetch( server.url + path, { headers: { cookie } })
}

async function getList( query = 'order=date:desc', cookie = '' ) {
  return await ( await load( `/api/_alchemy/documents?collection=news&${query}`, cookie )).json() as Item[]
}

async function getTitles( cookie = '', query?: string ) {
  return ( await getList( query, cookie )).map( item => item.title )
}

async function getPage( path: string ) {
  return ( await ( await load( `/api/_alchemy/page?path=${path}`, ana )).json() as { page: PageInfo | null }).page
}

const MESSAGE = 'New texts'

async function getDrafts() {
  return await ( await load( '/api/_alchemy/drafts', ana )).json() as Draft[]
}

async function publish( override: Partial<PublishRequest> = {}, filter: ( draft: Draft ) => boolean = () => true ) {
  const drafts   = ( await getDrafts()).filter( filter ).map(({ id, field, updatedAt, collection }) => ({ id, field, updatedAt, collection, ...override }))
  const response = await send( 'POST', 'publish', { drafts, message: MESSAGE })
  return { status: response.status, body: await response.json() }
}

async function succeed( response: Promise<Response> ) {
  const { status, ...result } = await response.then( async item => ({ status: item.status, body: await item.json() }))
  expect( status, JSON.stringify( result )).toBe( 200 )
  return result.body
}

const create  = ( slug = 'nov-leb', title = 'Нов леб' ) => send( 'POST', 'page', { slug, collection: 'news', values: { title, date: '2026-12-20' } })
const copy    = ( id: string, slug: string, title: string ) => send( 'POST', 'page', { copy: id, slug, title, collection: 'news' })
const remove  = ( id: string ) => send( 'DELETE', 'page', { id, collection: 'news' })
const change  = ( id: string, field: string, value: unknown, previous: unknown, collection = 'news' ) => send( 'PATCH', 'field', { id, field, value, previous, collection })

async function write( id: string, text: string, collection = 'news' ) {
  const { version } = await ( await load( `/api/_alchemy/text?id=${id}&field=body&collection=${collection}`, ana )).json()
  const content: BlockContent = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }
  return send( 'PATCH', 'text', { id, field: 'body', version, content, collection })
}

function countPublished() {
  const opened = new DatabaseSync( database )
  const rows   = opened.prepare( 'SELECT field FROM published' ).all()
  opened.close()
  return rows.length
}

async function start( folder: string, settings: Record<string, string> = {}) {
  server = await startSite( folder, 'production', { ...googleSettings, ...github.settings, NUXT_ALCHEMY_GITHUB_FOLDER: 'site', NUXT_ALCHEMY_DATABASE: database, ...settings })
  ana    = ( await signIn( server.url, 'ana@example.com' )).cookie
}

beforeAll( async () => {
  site = await createSite( 'pages' )
  // Lists may be cached for visitors
  const config = await readFile( `${site.folder}/nuxt.config.ts`, 'utf8' )
  await writeFile( `${site.folder}/nuxt.config.ts`, config.replace( 'defineNuxtConfig({', 'defineNuxtConfig({\n  routeRules: { \'/news\': { swr: 3600 } },' ))
  // A project's own endpoint, for what the ready-made ones don't do
  await mkdir( `${site.folder}/server/api`, { recursive: true })
  await writeFile( `${site.folder}/server/api/own.get.ts`, `export default defineEventHandler( async event => {
    const { path, locale } = getQuery( event )
    return {
      list:    ( await getEditableDocuments( event, 'news', { locale, withHidden: true })).map( ({ title, published }) => ({ title, published })),
      page:    ( await getEditableDocument( event, 'news', { path, locale, withHidden: true }))?.title ?? null,
      locales: await getEditableLocales( event, 'news', path )
    }
  })` )
  original = await readContent( site.folder )
  // What a deploy builds after one page was added and another deleted
  newer = await createSite( 'pages-newer' )
  await writeFile( `${newer.folder}/content/news/nov-leb.md`, '---\ntitle: Нов леб\ndate: 2026-12-20\n---\n\n' )
  await Promise.all([ 'news/winter.md', 'mk/news/winter.md' ].map( name => rm( `${newer.folder}/content/${name}` )))
  // And one has another address
  await rm( `${newer.folder}/content/news/oven.md` )
  await writeFile( `${newer.folder}/content/news/stove.md`, original[files.oven]!.replace( 'summary: More room.\n', 'summary: More room.\noldAddresses:\n  - oven\n' ))
  await Promise.all([ buildSite( site.folder ), buildSite( newer.folder ) ])
})

beforeEach( async () => {
  github   = await startGitHub( original )
  database = `${site.folder}/.data/${crypto.randomUUID()}.sqlite`
  await start( site.folder )
})

afterEach( async () => {
  await server.stop()
  await github.stop()
})

afterAll(() => Promise.all([ site?.remove(), newer?.remove() ]))

describe( 'lists', () => {
  it( 'sort, end where asked, and leave the text out', async () => {
    expect( await getTitles()).toEqual([ 'Winter hours', 'New oven' ])
    expect( await getTitles( '', 'order=title:asc&limit=1' )).toEqual([ 'New oven' ])
    expect( await getTitles( '', '' )).toEqual([ 'New oven', 'Winter hours' ])
    // Without a summary, a page comes last either way
    for ( const direction of [ 'asc', 'desc' ])
      expect( await getTitles( '', `order=summary:${direction}` )).toEqual([ 'New oven', 'Winter hours' ])
    const [ item ] = await getList()
    expect( item ).not.toHaveProperty( 'body' )
    expect( item ).not.toHaveProperty( '$alchemy' )
    expect(( await getList( 'withText=true' ))[0] ).toHaveProperty( 'body' )
    for ( const query of [ 'order=secret:asc', 'order=date:up', 'limit=0', 'limit=x' ])
      expect(( await load( `/api/_alchemy/documents?collection=news&${query}` )).status ).toBe( 400 )
    expect(( await load( '/api/_alchemy/documents?collection=secret' )).status ).toBe( 404 )
  })
  it( 'show the main language where a translation is missing', async () => {
    expect( await getTitles( '', 'order=date:desc&locale=mk' )).toEqual([ 'Зима', 'New oven' ])
    const [ item ] = await getList( 'order=date:desc&locale=mk', ana )
    expect( item ).toMatchObject({ date: '2026-12-01', $alchemy: { collection: 'news_mk', missing: [ 'date' ] } })
  })
  it( 'follow drafts for editors only', async () => {
    await succeed( change( 'news/news/oven.md', 'date', '2026-12-31', '2026-11-12' ))
    expect( await getTitles( ana )).toEqual([ 'New oven', 'Winter hours' ])
    expect( await getTitles()).toEqual([ 'Winter hours', 'New oven' ])
    expect(( await load( '/api/_alchemy/documents?collection=news', ana )).headers.get( 'cache-control' )).toBe( 'private, no-store' )
  })
})

describe( 'a new page', () => {
  it( 'needs an editor, a collection that allows it, and valid values', async () => {
    const body = { slug: 'x', values: { title: 'X', date: '2026-12-20' }, collection: 'news' }
    expect(( await send( 'POST', 'page', body, '' )).status ).toBe( 401 )
    expect(( await send( 'POST', 'page', body, ana, 'https://evil.example' )).status ).toBe( 403 )
    expect(( await send( 'POST', 'page', { ...body, collection: 'story' })).status ).toBe( 400 )
    expect(( await load( '/api/_alchemy/page?path=/news/winter' )).status ).toBe( 401 )
    const empty = await send( 'POST', 'page', { slug: 'Нов леб', collection: 'news', values: {} })
    expect( empty.status ).toBe( 422 )
    expect( Object.keys(( await empty.json()).data.problems )).toEqual([ '$slug', 'title', 'date' ])
    for ( const slug of [ '../home', 'a/b', 'index' ])
      expect(( await create( slug )).status ).toBe( 422 )
    expect(( await ( await create( 'winter' )).json()).data.problems.$slug ).toBe( 'Another page already has this address.' )
    expect( await getDrafts()).toEqual([])
  })
  it( 'is a draft in every language, and can be edited like any other', async () => {
    expect( await succeed( create())).toEqual({ id: FRESH, path: '/news/nov-leb', locale: 'en', target: 'draft', collection: 'news' })
    expect(( await create()).status ).toBe( 422 )
    await succeed( change( FRESH, 'title', 'Fresh bread', 'Нов леб' ))
    await succeed( write( FRESH, 'Baked at night.' ))
    const english = await ( await load( '/news/nov-leb', ana )).text()
    expect( english ).toContain( '<h1>Fresh bread</h1>' )
    expect( english ).toContain( 'Baked at night.' )
    expect( await ( await load( '/mk/news/nov-leb', ana )).text()).toContain( 'Fresh bread' )
    expect( await getTitles( ana )).toEqual([ 'Fresh bread', 'Winter hours', 'New oven' ])
    expect( await getPage( '/mk/news/nov-leb' )).toMatchObject({ id: FRESH, title: 'Fresh bread', isNew: true, isDeleted: false })
    for ( const path of [ '/news/nov-leb', '/mk/news/nov-leb' ])
      expect(( await load( path )).status ).toBe( 404 )
    expect( await getTitles()).toEqual([ 'Winter hours', 'New oven' ])
    expect( github.getFiles()).toEqual( original )
  })
  it( 'is published with everything written on it, and shows before the next build', async () => {
    expect( await ( await load( '/news' )).text()).not.toContain( 'Fresh bread' )
    await succeed( create())
    await succeed( change( FRESH, 'title', 'Fresh bread', 'Нов леб' ))
    await succeed( write( FRESH, 'Baked at night.' ))
    await succeed( change( 'news_mk/news/nov-leb.md', 'title', 'Свеж леб', null, 'news_mk' ))
    expect( await publish()).toMatchObject({ status: 200, body: { published: 4 } })
    expect( github.getFiles()[files.fresh] ).toBe( '---\ntitle: Fresh bread\ndate: 2026-12-20\n---\n\nBaked at night.\n' )
    expect( github.getFiles()['site/content/mk/news/nov-leb.md'] ).toBe( '---\ntitle: Свеж леб\n---\n\n' )
    expect( github.getHead().message ).toContain( `- Add page (${FRESH})` )
    expect( await getDrafts()).toEqual([])
    const html = await ( await load( '/news/nov-leb' )).text()
    expect( html ).toContain( 'Baked at night.' )
    expect( html ).not.toContain( '$alchemy' )
    expect( await ( await load( '/mk/news/nov-leb' )).text()).toContain( 'Свеж леб' )
    expect( await ( await load( '/news' )).text()).toContain( 'Fresh bread' )
    expect( await getTitles( '', 'order=date:desc&locale=mk' )).toEqual([ 'Свеж леб', 'Зима', 'New oven' ])
    // From here on it is a page like any other
    await succeed( change( FRESH, 'title', 'Night bread', 'Fresh bread' ))
    await succeed( write( FRESH, 'Baked at dawn.' ))
    expect( await publish()).toMatchObject({ status: 200, body: { published: 2 } })
    expect( github.getFiles()[files.fresh] ).toBe( '---\ntitle: Night bread\ndate: 2026-12-20\n---\n\nBaked at dawn.\n' )
    const changed = await ( await load( '/news/nov-leb' )).text()
    expect( changed ).toContain( '<h1>Night bread</h1>' )
    expect( changed ).toContain( 'Baked at dawn.' )
  })
  it( 'can start hidden, and shows once it is turned on', async () => {
    const values = { title: 'Нов леб', date: '2026-12-20' }
    await succeed( send( 'POST', 'page', { slug: 'nov-leb', values, isHidden: true, collection: 'news' }))
    expect(( await load( '/news/nov-leb', ana )).status ).toBe( 200 )
    expect(( await publish()).status ).toBe( 200 )
    expect( github.getFiles()[files.fresh] ).toContain( 'published: false' )
    expect(( await load( '/news/nov-leb' )).status ).toBe( 404 )
    expect( await getTitles()).not.toContain( 'Нов леб' )
    await succeed( change( FRESH, 'published', true, false ))
    expect(( await publish()).status ).toBe( 200 )
    expect(( await load( '/news/nov-leb' )).status ).toBe( 200 )
  })
  it( 'takes its drafts along to another address, until it is published', async () => {
    await succeed( create())
    await succeed( write( FRESH, 'Baked at night.' ))
    await succeed( change( 'news_mk/news/nov-leb.md', 'title', 'Свеж леб', null, 'news_mk' ))
    const move = ( id: string, slug: string ) => send( 'PATCH', 'page', { id, slug, collection: 'news' })
    expect(( await move( FRESH, 'winter' )).status ).toBe( 422 )
    expect(( await send( 'PATCH', 'page', { id: WINTER, slug: 'summer', isNew: true, collection: 'news' })).status ).toBe( 409 )
    expect( await succeed( move( FRESH, 'rye' ))).toMatchObject({ path: '/news/rye' })
    expect(( await load( '/news/nov-leb', ana )).status ).toBe( 404 )
    expect( await ( await load( '/news/rye', ana )).text()).toContain( 'Baked at night.' )
    expect( await ( await load( '/mk/news/rye', ana )).text()).toContain( 'Свеж леб' )
    expect(( await publish()).status ).toBe( 200 )
    expect( github.getFiles()).toHaveProperty([ 'site/content/news/rye.md' ])
    expect( github.getFiles()).not.toHaveProperty([ files.fresh ])
    expect( await succeed( move( 'news/news/rye.md', 'spelt' ))).toMatchObject({ path: '/news/rye', isMoved: false })
  })
  it( 'goes with everything written on it when it is undone', async () => {
    await succeed( create())
    await succeed( write( FRESH, 'Baked at night.' ))
    await succeed( change( 'news_mk/news/nov-leb.md', 'title', 'Свеж леб', null, 'news_mk' ))
    await succeed( change( WINTER, 'title', 'Winter', 'Winter hours' ))
    await succeed( send( 'DELETE', 'draft', { id: FRESH, field: '$page', collection: 'news' }))
    expect(( await getDrafts()).map( draft => draft.id )).toEqual([ WINTER ])
    await succeed( create())
    await succeed( remove( FRESH ))
    expect(( await getDrafts()).map( draft => draft.id )).toEqual([ WINTER ])
    expect(( await load( '/news/nov-leb', ana )).status ).toBe( 404 )
  })
  it( 'cannot be left out when its texts are published', async () => {
    await succeed( create())
    await succeed( change( 'news_mk/news/nov-leb.md', 'title', 'Свеж леб', null, 'news_mk' ))
    expect(( await publish({}, draft => draft.field !== '$page' )).status ).toBe( 409 )
    expect( github.getFiles()).toEqual( original )
  })
  it( 'can go first, with its translation published later', async () => {
    await succeed( create())
    await succeed( write( FRESH, 'Baked at night.' ))
    await succeed( change( 'news_mk/news/nov-leb.md', 'title', 'Свеж леб', null, 'news_mk' ))
    const drafts = await getDrafts()
    expect( drafts.filter( draft => draft.newPage ).map( draft => draft.field ).sort()).toEqual([ 'body', 'title' ])
    expect( drafts.find( draft => draft.collection === 'news_mk' )!.newPage ).toEqual({ id: FRESH, collection: 'news' })
    expect( await publish({}, draft => draft.collection === 'news' )).toMatchObject({ status: 200, body: { published: 2 } })
    expect( github.getFiles()).not.toHaveProperty([ 'site/content/mk/news/nov-leb.md' ])
    expect( await ( await load( '/mk/news/nov-leb' )).text()).not.toContain( 'Свеж леб' )
    expect(( await getDrafts()).map( draft => draft.newPage )).toEqual([ undefined ])
    expect( await publish()).toMatchObject({ status: 200, body: { published: 1 } })
    expect( github.getFiles()['site/content/mk/news/nov-leb.md'] ).toContain( 'title: Свеж леб' )
    expect( await ( await load( '/mk/news/nov-leb' )).text()).toContain( 'Свеж леб' )
  })
  it( 'goes to one editor when two take the same address at once', async () => {
    const statuses = ( await Promise.all([ create(), create( 'nov-leb', 'Other' ), create( 'nov-leb', 'Third' ) ])).map( response => response.status )
    expect( statuses.filter( status => status === 200 )).toHaveLength( 1 )
    expect( statuses.every( status => [ 200, 409, 422 ].includes( status ))).toBe( true )
    expect( await getDrafts()).toHaveLength( 1 )
  })
  it( 'never replaces a file someone else added meanwhile', async () => {
    await succeed( create())
    github.push({ [files.fresh]: '---\ntitle: Theirs\ndate: 2026-01-01\n---\n' })
    const { status, body } = await publish()
    expect( status ).toBe( 409 )
    expect( body.data.issues ).toMatchObject([{ id: FRESH, field: '$page', message: expect.stringContaining( 'Another page has this address' ) }])
    expect( github.getFiles()[files.fresh] ).toContain( 'Theirs' )
  })
  it( 'is not published twice when the answer got lost', async () => {
    await succeed( create())
    github.failWhen( call => call.method === 'PATCH' ? { status: 500, isApplied: true } : undefined )
    expect(( await publish()).status ).toBe( 502 )
    github.failWhen()
    const { sha } = github.getHead()
    expect(( await publish()).status ).toBe( 200 )
    expect( github.getHead().sha ).toBe( sha )
    expect(( await load( '/news/nov-leb' )).status ).toBe( 200 )
  })
})

describe( 'a copy', () => {
  it( 'starts from what the editor sees, in the main language', async () => {
    await succeed( change( 'news/news/oven.md', 'summary', 'Even more room.', 'More room.' ))
    expect( await publish()).toMatchObject({ status: 200 })
    await succeed( change( 'news/news/oven.md', 'date', '2026-12-31', '2026-11-12' ))
    await succeed( write( 'news/news/oven.md', 'Still a draft.' ))
    expect(( await copy( 'news/news/oven.md', 'winter', 'Second oven' )).status ).toBe( 422 )
    expect(( await copy( 'news/news/gone.md', 'second-oven', 'Second oven' )).status ).toBe( 404 )
    await succeed( copy( 'news/news/oven.md', 'second-oven', 'Second: oven' ))
    const isCopy = ( draft: Draft ) => draft.id.includes( 'second-oven' )
    expect( await publish({}, isCopy )).toMatchObject({ status: 200, body: { published: 1 } })
    expect( github.getFiles()['site/content/news/second-oven.md'] ).toBe( '---\n# Big day\ntitle: "Second: oven"\ndate: 2026-12-31\nsummary: Even more room.\n---\n\nStill a draft.\n' )
    expect( github.getFiles()[files.oven] ).toContain( '2026-11-12' )
  })
  it( 'does not take translations along', async () => {
    await succeed( send( 'POST', 'page', { copy: 'news_mk/news/winter.md', slug: 'winter-again', title: 'Winter again', collection: 'news_mk' }))
    expect(( await publish()).status ).toBe( 200 )
    expect( Object.keys( github.getFiles()).filter( path => path.includes( 'winter-again' ))).toEqual([ 'site/content/news/winter-again.md' ])
  })
})

describe( 'another address', () => {
  const OVEN = 'news/news/oven.md'
  const move = ( id: string, slug: string, cookie?: string ) => send( 'PATCH', 'page', { id, slug, collection: 'news' }, cookie )
  const go   = async ( path: string, cookie = '' ) => { const response = await fetch( server.url + path, { redirect: 'manual', headers: { cookie } }); return [ response.status, response.headers.get( 'location' ) ] }

  it( 'waits until it is published, and can be taken back', async () => {
    expect(( await move( WINTER, 'cold', '' )).status ).toBe( 401 )
    expect( await succeed( move( WINTER, 'cold' ))).toMatchObject({ id: WINTER, path: '/news/winter', isMoved: false })
    expect( await succeed( move( WINTER, 'frost' ))).toMatchObject({ path: '/news/winter' })
    expect( await getDrafts()).toMatchObject([{ id: WINTER, value: { to: 'frost', from: 'winter', path: '/news/frost', links: [], action: 'move' } }])
    expect( await getPage( '/news/winter' )).toMatchObject({ slug: 'winter', newSlug: 'frost', isNew: false })
    for ( const cookie of [ '', ana ])
      expect([ await go( '/news/winter', cookie ), await go( '/news/frost', cookie ) ]).toEqual([[ 200, null ], [ 404, null ]])
    // Taken by now, though nothing is there yet
    for ( const slug of [ 'frost', 'winter' ])
      expect(( await ( await move( OVEN, slug )).json()).data.problems.$slug ).toBe( 'Another page already has this address.' )
    expect(( await create( 'frost' )).status ).toBe( 422 )
    await succeed( move( WINTER, 'winter' ))
    expect( await getDrafts()).toEqual([])
    await succeed( move( WINTER, 'frost' ))
    await succeed( remove( WINTER ))
    expect( await getDrafts()).toMatchObject([{ value: { action: 'delete' } }])
    expect(( await move( WINTER, 'frost' )).status ).toBe( 409 )
  })
  it( 'renames the page in every language, with links to it, and old ones go there', async () => {
    await succeed( change( 'home/home.yml', 'noticeLink', '/news/winter?from=home#top', null, 'home' ))
    expect(( await publish()).status ).toBe( 200 )
    await succeed( change( WINTER, 'title', 'Cold days', 'Winter hours' ))
    await succeed( move( WINTER, 'frost' ))
    expect(( await getDrafts()).find( draft => draft.field === '$page' )!.value ).toMatchObject({ links: [{ id: 'home/home.yml' }] })
    expect( await publish()).toMatchObject({ status: 200, body: { published: 2 } })
    expect( github.getFiles()).not.toHaveProperty([ files.winter ])
    expect( github.getFiles()).not.toHaveProperty([ files.winterMk ])
    expect( github.getFiles()['site/content/news/frost.md'] ).toBe( original[files.winter]!.replace( 'Winter hours', 'Cold days' ).replace( '12-01\n', '12-01\noldAddresses:\n  - winter\n' ))
    expect( github.getFiles()['site/content/mk/news/frost.md'] ).toBe( original[files.winterMk] )
    expect( github.getFiles()['site/content/home.yml'] ).toContain( 'noticeLink: /news/frost?from=home#top' )
    expect( github.getHead().message ).toContain( `- Change address from winter to frost (${WINTER})` )
    expect( github.getHead().message ).toContain( '- Update links (home/home.yml)' )
    expect( await getDrafts()).toEqual([])
    expect( await go( '/news/winter?a=1&b=2' )).toEqual([ 301, '/news/frost?a=1&b=2' ])
    expect( await go( '/mk/news/winter' )).toEqual([ 301, '/mk/news/frost' ])
    expect( await go( '/news/winter/' )).toEqual([ 301, '/news/frost/' ])
    expect( await go( '//news/winter' )).not.toEqual([ 301, expect.anything() ])
    expect(( await fetch( `${server.url}/news/winter`, { redirect: 'manual' })).headers.get( 'cache-control' )).toBe( 'no-cache' )
    expect(( await ( await load( '/api/_alchemy/document?collection=news&path=/news/winter' )).json()).data ).toEqual({ movedTo: '/news/frost' })
    expect( await ( await load( '/news/frost' )).text()).toContain( 'Cold days' )
    expect( await ( await load( '/mk/news/frost' )).text()).toContain( 'Отвораме во осум' )
    expect( await getTitles( '', 'order=date:desc&locale=mk' )).toEqual([ 'Зима', 'New oven' ])
    expect( JSON.stringify( await ( await load( '/api/_alchemy/document?collection=home' )).json())).toContain( '/news/frost?from=home#top' )
    // Nobody else gets the old one, and it can't come back before the build knows
    for ( const response of [ await create( 'winter' ), await move( OVEN, 'winter' ) ])
      expect(( await response.json()).data.problems.$slug ).toBe( 'Another page had this address before, and old links lead there.' )
    expect(( await ( await move( 'news/news/frost.md', 'winter' )).json()).data.problems.$slug ).toContain( 'Try again in a few minutes' )
  })
  it( 'leads from every earlier one straight to the newest, and takes drafts along', async () => {
    await succeed( move( WINTER, 'frost' ))
    await publish()
    await succeed( change( 'news_mk/news/frost.md', 'title', 'Мраз', 'Зима', 'news_mk' ))
    await succeed( change( 'home/home.yml', 'noticeLink', '/mk/news/frost', null, 'home' ))
    await succeed( move( 'news/news/frost.md', 'ice' ))
    expect( await publish({}, draft => draft.field === '$page' )).toMatchObject({ status: 200, body: { published: 1 } })
    expect( await go( '/news/winter' )).toEqual([ 301, '/news/ice' ])
    expect( await go( '/news/frost' )).toEqual([ 301, '/news/ice' ])
    expect(( await getDrafts()).map(({ id, value }) => [ id, value ])).toEqual( expect.arrayContaining([[ 'news_mk/news/ice.md', 'Мраз' ], [ 'home/home.yml', '/mk/news/ice' ]]))
    expect(( await publish()).status ).toBe( 200 )
    expect( github.getFiles()['site/content/mk/news/ice.md'] ).toContain( 'title: Мраз' )
    // A copy has no past
    await succeed( copy( 'news/news/ice.md', 'snow', 'Snow' ))
    await publish()
    expect( github.getFiles()['site/content/news/snow.md'] ).not.toContain( 'oldAddresses' )
    // Old links end with the page
    await succeed( remove( 'news/news/ice.md' ))
    await publish()
    expect( await go( '/news/winter' )).toEqual([ 404, null ])
  })
  it( 'says nothing about a hidden page', async () => {
    await succeed( change( WINTER, 'published', false, true ))
    await succeed( move( WINTER, 'secret' ))
    await publish()
    expect( await go( '/news/winter' )).toEqual([ 404, null ])
    expect( await go( '/news/winter', ana )).toEqual([ 301, '/news/secret' ])
  })
  it( 'keeps what someone else changed, and stops when they moved or deleted the page', async () => {
    await succeed( move( WINTER, 'frost' ))
    github.push({ [files.winter]: original[files.winter]!.replace( 'Winter hours', 'Theirs' ) })
    expect(( await publish()).status ).toBe( 200 )
    expect( github.getFiles()['site/content/news/frost.md'] ).toContain( 'title: Theirs' )
    await succeed( move( OVEN, 'stove' ))
    github.push({ 'site/content/news/stove.md': '---\ntitle: Theirs\ndate: 2026-01-01\n---\n' })
    const { status, body } = await publish()
    expect( status ).toBe( 409 )
    expect( body.data.issues ).toMatchObject([{ id: OVEN, message: expect.stringContaining( 'Another page has this address' ) }])
    expect( github.getFiles()).toHaveProperty([ files.oven ])
  })
  it( 'is not published twice when the answer got lost', async () => {
    await succeed( change( WINTER, 'title', 'Cold days', 'Winter hours' ))
    await succeed( move( WINTER, 'frost' ))
    github.failWhen( call => call.method === 'PATCH' ? { status: 500, isApplied: true } : undefined )
    expect(( await publish()).status ).toBe( 502 )
    github.failWhen()
    const { sha } = github.getHead()
    expect(( await publish()).status ).toBe( 200 )
    expect( github.getHead().sha ).toBe( sha )
    expect( await go( '/news/winter' )).toEqual([ 301, '/news/frost' ])
    expect( await ( await load( '/news/frost' )).text()).toContain( 'Cold days' )
  })
  it( 'works from the file once it is built, and can be undone in the history', async () => {
    await succeed( change( OVEN, 'title', 'Big oven', 'New oven' ))
    await publish()
    const renamed = ( await ( await load( '/api/_alchemy/history', ana )).json()).entries[0].version as string
    await succeed( move( OVEN, 'stove' ))
    await publish()
    const version    = github.getHead().sha
    const getChanges = async ( from = version ) => await ( await load( `/api/_alchemy/changes?version=${from}`, ana )).json()
    const restore    = async ( from = version ) => send( 'POST', 'restore', { version: from, changes: await getChanges( from ) })
    expect( await getChanges()).toMatchObject([{ id: 'news/news/stove.md', field: '$page', value: { to: 'stove', from: 'oven', action: 'move' } }])
    expect(( await restore()).status ).toBe( 409 )
    await server.stop()
    await start( newer.folder )
    expect( await go( '/news/oven' )).toEqual([ 301, '/news/stove' ])
    expect( await go( '/mk/news/oven' )).toEqual([ 301, '/mk/news/stove' ])
    // What was published before still finds the page
    expect(( await getChanges( renamed ))[0] ).toMatchObject({ id: OVEN, field: 'title' })
    expect(( await getChanges( renamed ))[0].state ).not.toBe( 'locked' )
    await succeed( restore())
    expect( await getDrafts()).toMatchObject([{ id: 'news/news/stove.md', value: { to: 'oven', from: 'stove' } }])
    expect( await getChanges()).toMatchObject([{ state: 'undone' }])
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[files.oven] ).toContain( 'oldAddresses:\n  - stove\n' )
    expect([ await go( '/news/oven' ), await go( '/news/stove' ) ]).toEqual([[ 200, null ], [ 301, '/news/oven' ]])
  })
})

describe( 'a deleted page', () => {
  it( 'stays for visitors until that is published, and comes back with its drafts', async () => {
    await succeed( change( WINTER, 'title', 'Winter', 'Winter hours' ))
    expect(( await send( 'DELETE', 'page', { id: WINTER, collection: 'news' }, '' )).status ).toBe( 401 )
    await succeed( remove( WINTER ))
    expect(( await remove( WINTER )).status ).toBe( 409 )
    expect(( await getDrafts()).map( draft => draft.value )).toEqual([{ path: '/news/winter', title: 'Winter', action: 'delete' }])
    expect(( await load( '/news/winter' )).status ).toBe( 200 )
    expect( await getTitles()).toEqual([ 'Winter hours', 'New oven' ])
    expect( await getTitles( ana )).toEqual([ 'New oven' ])
    // Editors still see the page itself, but can only bring it back
    expect( await getPage( '/news/winter' )).toMatchObject({ isDeleted: true })
    expect( await ( await load( '/api/_alchemy/document?collection=news&path=/news/winter', ana )).json()).not.toHaveProperty( '$alchemy' )
    expect(( await change( WINTER, 'title', 'Cold', 'Winter' )).status ).toBe( 409 )
    await succeed( send( 'DELETE', 'draft', { id: WINTER, field: '$page', collection: 'news' }))
    expect( await getTitles( ana )).toEqual([ 'Winter', 'New oven' ])
    expect(( await getDrafts()).length ).toBe( 1 )
  })
  it( 'is gone in all languages once published', async () => {
    await succeed( change( 'news_mk/news/winter.md', 'title', 'Ладно', 'Зима', 'news_mk' ))
    await succeed( remove( WINTER ))
    expect( await publish()).toMatchObject({ status: 200, body: { published: 1 } })
    const { [files.winter]: _, [files.winterMk]: __, ...rest } = original
    expect( github.getFiles()).toEqual( rest )
    expect( github.getHead().message ).toContain( '- Delete page (news/news/winter.md)' )
    for ( const path of [ '/news/winter', '/mk/news/winter' ])
      expect(( await load( path )).status ).toBe( 404 )
    expect( await ( await load( '/news' )).text()).not.toContain( 'Winter hours' )
    expect( await getDrafts()).toEqual([])
    // The build still has it, so a new page there can't be told apart
    expect(( await ( await create( 'winter' )).json()).data.problems.$slug ).toContain( 'A deleted page had this address' )
  })
  it( 'raises no question about what was published here before', async () => {
    await succeed( change( WINTER, 'title', 'Winter: "short" hours', 'Winter hours' ))
    await succeed( write( WINTER, 'We open at nine.' ))
    await succeed( change( 'news_mk/news/oven.md', 'title', 'Печка', null, 'news_mk' ))
    expect(( await publish()).status ).toBe( 200 )
    await succeed( remove( WINTER ))
    await succeed( remove( 'news/news/oven.md' ))
    expect( await publish()).toMatchObject({ status: 200, body: { published: 2 } })
    expect( Object.keys( github.getFiles()).filter( path => path.includes( '/news/' ))).toEqual([])
    expect( await getTitles()).toEqual([])
  })
  it( 'can be one that no build has seen', async () => {
    await succeed( create())
    await publish()
    await succeed( remove( FRESH ))
    expect(( await load( '/news/nov-leb' )).status ).toBe( 200 )
    expect(( await publish()).status ).toBe( 200 )
    expect( github.getFiles()).toEqual( original )
    expect(( await load( '/news/nov-leb' )).status ).toBe( 404 )
  })
  it( 'asks which one counts when someone changed it since', async () => {
    for ( const choice of [ 'theirs', 'mine' ] as const ) {
      await succeed( remove( WINTER ))
      const text = original[files.winterMk]!.replace( 'осум', choice )
      github.push({ [files.winterMk]: text })
      const { status, body } = await publish()
      expect( status ).toBe( 409 )
      const [ issue ] = body.data.issues
      expect( issue ).toMatchObject({ id: WINTER, field: '$page', message: expect.stringContaining( 'Choose which one counts' ) })
      // A decision is about the version the editor was asked about
      github.push({ [files.winterMk]: `${text}\nMore.\n` })
      expect(( await publish({ choice, theirs: issue.theirs })).status ).toBe( 409 )
      github.push({ [files.winterMk]: text })
      expect( await publish({ choice, theirs: issue.theirs })).toMatchObject({ status: 200 })
      expect( files.winter in github.getFiles()).toBe( choice === 'theirs' )
      expect(( await load( '/news/winter' )).status ).toBe( choice === 'theirs' ? 200 : 404 )
      expect( await getDrafts()).toEqual([])
    }
  })
})

describe( 'the details of a page', () => {
  const getDetails = async ( path: string, locale = 'en', shown: string[] = [], cookie = ana ) => {
    const query    = new URLSearchParams([ [ 'path', path ], [ 'locale', locale ], ...shown.map( name => [ 'shown', name ]) ])
    const response = await load( `/api/_alchemy/details?${query}`, cookie )
    return { status: response.status, body: await response.json() as PageDetails[] }
  }
  const getHead = async ( path: string, cookie = '' ) => {
    const html = await ( await load( path, cookie )).text()
    return [ html.match( /<title>(.*?)<\/title>/ )?.[1], html.match( /<meta name="description" content="(.*?)"/ )?.[1] ]
  }
  it( 'have the page itself and the data it shows, for editors only', async () => {
    expect(( await getDetails( '/news/winter', 'en', [], '' )).status ).toBe( 401 )
    const { body } = await getDetails( '/news/winter', 'en', [ 'home:home/home.yml', 'news:news/news/winter.md', 'site:site/site.yml', 'secret:a.yml', 'home:home/gone.yml' ])
    expect( body.map( item => item.document.$alchemy!.id )).toEqual([ WINTER, 'home/home.yml' ])
    expect( body[0] ).toMatchObject({ document: { title: 'Winter hours', $alchemy: { generated: expect.arrayContaining([ 'description' ]) } }, visibility: { id: WINTER, collection: 'news', isPublished: true } })
    expect( body.map( item => item.name )).toEqual([ 'news', 'home' ])
    expect( body.map( item => item.isOwn )).toEqual([ true, false ])
    expect( body[0]!.document ).not.toHaveProperty( 'body' )
    expect( body[1] ).not.toHaveProperty( 'visibility' )
    expect(( await getDetails( '/news' )).body ).toEqual([])
    const [ translated ] = ( await getDetails( '/mk/news/winter', 'mk' )).body
    expect( translated ).toMatchObject({ document: { $alchemy: { collection: 'news_mk' } }, visibility: { id: WINTER, collection: 'news' } })
  })
  it( 'take the description from the text until someone writes one', async () => {
    expect( await getHead( '/news/winter' )).toEqual([ 'Winter hours', 'We open at eight.' ])
    expect( await getHead( '/mk/news/winter' )).toEqual([ 'Зима', 'Отвораме во осум.' ])
    expect( await ( await load( '/api/_alchemy/document?collection=news&path=/news/winter' )).text()).not.toMatch( /alchemy|generated/ )
    await succeed( write( WINTER, 'We open at nine.' ))
    expect( await getHead( '/news/winter', ana )).toEqual([ 'Winter hours', 'We open at nine.' ])
    await succeed( change( WINTER, 'description', 'Our hours in winter.', null ))
    await succeed( change( WINTER, 'title', 'Winter', 'Winter hours' ))
    expect( await getHead( '/news/winter', ana )).toEqual([ 'Winter', 'Our hours in winter.' ])
    expect( await getHead( '/news/winter' )).toEqual([ 'Winter hours', 'We open at eight.' ])
    expect( await publish()).toMatchObject({ status: 200, body: { published: 3 } })
    expect( github.getFiles()[files.winter] ).toBe( '---\ntitle: Winter\ndate: 2026-12-01\ndescription: Our hours in winter.\n---\n\nWe open at nine.\n' )
    expect( await getHead( '/news/winter' )).toEqual([ 'Winter', 'Our hours in winter.' ])
    const page = await ( await load( '/api/_alchemy/document?collection=news&path=/news/winter' )).json()
    expect( page.seo ).toEqual({ title: 'Winter', description: 'Our hours in winter.' })
    // Nobody has translated it yet
    expect( await getHead( '/mk/news/winter' )).toEqual([ 'Зима', 'Our hours in winter.' ])
    await succeed( change( WINTER, 'description', null, 'Our hours in winter.' ))
    expect(( await publish()).status ).toBe( 200 )
    expect( await getHead( '/news/winter' )).toEqual([ 'Winter', 'We open at nine.' ])
  })
  it( 'accept a change to a description that was made from the text', async () => {
    await succeed( change( WINTER, 'description', 'Ours.', 'We open at eight.' ))
    expect(( await change( WINTER, 'description', 'Mine.', 'We open at eight.' )).status ).toBe( 409 )
  })
})

describe( 'the check before publishing', () => {
  const home  = 'home/home.yml'
  const check = async ( filter: ( draft: Draft ) => boolean = () => true ) => {
    const drafts = ( await getDrafts()).filter( filter ).map(({ id, field, collection }) => ({ id, field, collection }))
    return await succeed( send( 'POST', 'check', { drafts })) as TodoPage[]
  }
  const list  = ( pages: TodoPage[] ) => pages.flatMap( page => page.tasks.map( task => `${page.collection} ${task.kind} ${task.fields.join( ' ' )} ${task.state ?? ''}`.trim())).sort()
  it( 'is for editors only, and needs a list', async () => {
    expect(( await send( 'POST', 'check', { drafts: [] }, '' )).status ).toBe( 401 )
    expect(( await send( 'POST', 'check', { drafts: [] }, ana, 'https://evil.example' )).status ).toBe( 403 )
    for ( const body of [ {}, { drafts: 'all' }, { drafts: [{ id: home }] } ])
      expect(( await send( 'POST', 'check', body )).status ).toBe( 400 )
  })
  it( 'finds nothing in a good change, however much is left elsewhere', async () => {
    await succeed( change( 'news/news/oven.md', 'title', 'Newer oven', 'New oven' ))
    expect( await ( await load( '/api/_alchemy/todo', ana )).json()).not.toEqual([])
    expect( await check()).toEqual([])
  })
  it( 'only looks at the chosen drafts', async () => {
    await succeed( change( home, 'notice', 'Call [PHONE]', null, 'home' ))
    await succeed( change( home, 'hero.title', 'Fresh bread', 'Bread worth getting up for', 'home' ))
    expect( list( await check( draft => draft.field === 'hero.title' ))).toEqual([])
    expect( list( await check())).toContain( 'home fill notice' )
    // The text is new, so it can't be translated yet
    expect( list( await check())).toContain( 'home_mk translate notice' )
  })
  it( 'knows that a link needs the new page to be published too', async () => {
    await succeed( create())
    await succeed( change( home, 'noticeLink', '/news/nov-leb', null, 'home' ))
    expect( list( await check( draft => draft.field === 'noticeLink' ))).toEqual([ 'home link noticeLink deleted' ])
    expect( list( await check()).filter( task => task.includes( 'link' ))).toEqual([])
    expect(( await check()).find( page => page.id === 'news_mk/news/nov-leb.md' )).toMatchObject({ isUntouched: true, tasks: [{ kind: 'translate' }] })
  })
  it( 'finds published links to a page that is deleted or hidden', async () => {
    await succeed( change( home, 'noticeLink', '/news/winter', null, 'home' ))
    await publish()
    await succeed( remove( WINTER ))
    expect( list( await check())).toEqual([ 'home link noticeLink deleted' ])
    // Someone else's deletion that isn't chosen changes nothing
    await succeed( change( home, 'hero.title', 'Fresh bread', 'Bread worth getting up for', 'home' ))
    expect( list( await check( draft => draft.field === 'hero.title' ))).toEqual([])
    for ( const { id, field, collection } of await getDrafts())
      await succeed( send( 'DELETE', 'draft', { id, field, collection }))
    await succeed( change( WINTER, 'published', false, true ))
    expect( list( await check())).toEqual([ 'home link noticeLink hidden' ])
  })
  it( 'changes nothing, and never stops a publication', async () => {
    await succeed( change( home, 'notice', 'Call [PHONE]', null, 'home' ))
    const drafts = await getDrafts()
    await check()
    await check(() => false )
    expect( await getDrafts()).toEqual( drafts )
    expect( await publish()).toMatchObject({ status: 200 })
  })
})

describe( 'the published switch', () => {
  it( 'hides a page from visitors in all languages, once that is published', async () => {
    await succeed( change( WINTER, 'published', false, true ))
    expect(( await load( '/news/winter' )).status ).toBe( 200 )
    expect(( await publish()).status ).toBe( 200 )
    expect( github.getFiles()[files.winter] ).toContain( '\npublished: false\n' )
    for ( const path of [ '/news/winter', '/mk/news/winter' ]) {
      expect(( await load( path )).status ).toBe( 404 )
      expect(( await load( path, ana )).status ).toBe( 200 )
    }
    // A limit counts what visitors see
    for ( const locale of [ 'en', 'mk' ]) {
      expect( await getTitles( '', `order=date:desc&limit=1&locale=${locale}` )).toEqual([ 'New oven' ])
      expect( await getTitles( ana, `locale=${locale}` )).toHaveLength( 2 )
    }
    expect(( await load( '/api/_alchemy/document?collection=news&path=/news/winter' )).status ).toBe( 404 )
    await succeed( change( WINTER, 'published', true, false ))
    expect(( await load( '/news/winter' )).status ).toBe( 404 )
    await publish()
    expect(( await load( '/mk/news/winter' )).status ).toBe( 200 )
    expect( await getTitles()).toEqual([ 'Winter hours', 'New oven' ])
  })
  it( 'can keep a new page hidden after its first publication', async () => {
    await succeed( create())
    await succeed( change( FRESH, 'published', false, true ))
    expect( await publish()).toMatchObject({ status: 200, body: { published: 2 } })
    expect( github.getFiles()[files.fresh] ).toContain( 'published: false' )
    expect(( await load( '/news/nov-leb' )).status ).toBe( 404 )
    expect(( await load( '/news/nov-leb', ana )).status ).toBe( 200 )
  })
})

describe( 'a project\'s own endpoint', () => {
  const getOwn = async ( path: string, locale = 'mk', cookie = '' ) => await ( await load( `/api/own?path=${path}&locale=${locale}`, cookie )).json()
  it( 'can show hidden pages, which say so in every language', async () => {
    await succeed( change( WINTER, 'published', false, true ))
    await publish()
    expect( await getOwn( '/news/winter' )).toEqual({ page: 'Зима', locales: [ 'en', 'mk' ], list: expect.arrayContaining([ { title: 'Зима', published: false }, { title: 'New oven', published: true } ]) })
    expect(( await load( '/api/_alchemy/document?collection=news&path=/news/winter&locale=mk' )).status ).toBe( 404 )
  })
  it( 'knows in which languages a page was written', async () => {
    expect(( await getOwn( '/news/oven' )).locales ).toEqual([ 'en' ])
    await succeed( change( 'news_mk/news/oven.md', 'title', 'Нова печка', null, 'news_mk' ))
    expect(( await getOwn( '/news/oven' )).locales ).toEqual([ 'en' ])
    expect(( await getOwn( '/news/oven', 'mk', ana )).locales ).toEqual([ 'en', 'mk' ])
    await publish()
    expect(( await getOwn( '/mk/news/oven' )).locales ).toEqual([ 'en', 'mk' ])
    expect(( await getOwn( '/news/gone' )).locales ).toEqual([])
  })
})

it( 'shows visitors the site when the database can\'t be used', async () => {
  await server.stop()
  server = await startSite( site.folder, 'production', { ...googleSettings, ...github.settings, NUXT_ALCHEMY_DATABASE: '/dev/null/alchemy.sqlite' })
  expect( await getTitles()).toEqual([ 'Winter hours', 'New oven' ])
  expect(( await load( '/news/winter' )).status ).toBe( 200 )
  expect(( await load( '/news/gone' )).status ).toBe( 404 )
})

describe( 'a preview link', () => {
  const open  = async ( key: string, to = '/news', cookie = '' ) => {
    const response = await fetch( `${server.url}/alchemy/preview?${new URLSearchParams({ key, to })}`, { redirect: 'manual', headers: { cookie } })
    const cookies  = response.headers.getSetCookie()
    return { response, cookies, cookie: cookies.map( item => item.split( ';' )[0] ).join( '; ' ) }
  }
  const share = async ( cookie = ana ) => ( await succeed( send( 'POST', 'preview-link', {}, cookie ))).link as { key: string, expiresAt: number }
  const visit = async () => ( await open(( await share()).key )).cookie

  it( 'is made and withdrawn by editors only, on this site', async () => {
    for ( const method of [ 'POST', 'DELETE' ]) {
      expect(( await send( method, 'preview-link', {}, '' )).status ).toBe( 401 )
      expect(( await send( method, 'preview-link', {}, ana, 'https://evil.example' )).status ).toBe( 403 )
    }
    expect(( await load( '/api/_alchemy/preview-link' )).status ).toBe( 401 )
    expect( await ( await load( '/api/_alchemy/preview-link', ana )).json()).toEqual({ link: null })
    const link = await share()
    expect( link.key ).toMatch( /^[\w-]{43}$/ )
    expect( link.expiresAt - Date.now()).toBeGreaterThan( 6.9 * 86_400_000 )
    expect( link.expiresAt - Date.now()).toBeLessThan( 7.1 * 86_400_000 )
    // The same one until it ends, and another editor has their own
    expect( await share()).toEqual( link )
    const boris = ( await signIn( server.url, 'boris@example.com' )).cookie
    expect(( await share( boris )).key ).not.toBe( link.key )
    expect( await ( await load( '/api/_alchemy/preview-link', ana )).json()).toEqual({ link })
  })
  it( 'opens the page without its key in the address, and nowhere else', async () => {
    const { key }               = await share()
    const { cookies, response } = await open( key, '/news/winter?a=1' )
    expect([ response.status, response.headers.get( 'location' ) ]).toEqual([ 302, '/news/winter?a=1' ])
    expect( Object.fromEntries( response.headers )).toMatchObject({ 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'referrer-policy': 'no-referrer' })
    expect( cookies.find( cookie => cookie.startsWith( 'alchemy-preview=' ))).toMatch( /HttpOnly.*SameSite=Lax/i )
    expect( cookies.find( cookie => cookie.startsWith( 'alchemy-previewing=' ))).not.toContain( key )
    for ( const to of [ 'https://evil.example', '//evil.example', '/\\evil.example' ])
      expect(( await open( key, to )).response.headers.get( 'location' )).not.toContain( 'evil.example/' )
    // An editor goes on editing
    expect(( await open( key, '/news', ana )).cookies ).toEqual([])
  })
  it( 'shows every draft, but nothing to edit it with', async () => {
    expect( await ( await load( '/news' )).text()).toContain( 'Winter hours' )
    await succeed( create())
    await succeed( write( FRESH, 'Baked at night.' ))
    await succeed( change( WINTER, 'title', 'Cold hours', 'Winter hours' ))
    await succeed( change( 'news_mk/news/winter.md', 'title', 'Студ', 'Зима', 'news_mk' ))
    await succeed( remove( 'news/news/oven.md' ))
    const guest = await visit()
    expect( await getTitles( guest )).toEqual([ 'Нов леб', 'Cold hours' ])
    expect( await getTitles( guest, 'order=date:desc&locale=mk' )).toEqual([ 'Нов леб', 'Студ' ])
    for ( const [ path, text ] of [[ '/news/nov-leb', 'Baked at night.' ], [ '/news/winter', 'Cold hours' ], [ '/mk/news', 'Студ' ]] as const ) {
      const response = await load( path, guest )
      const html     = await response.text()
      expect( html, path ).toContain( text )
      expect( html ).toContain( '<meta name="alchemy-preview">' )
      expect( html ).not.toMatch( /\$alchemy|contenteditable|name="alchemy-editor"/ )
      expect( response.headers.get( 'cache-control' )).toBe( 'private, no-store' )
    }
    expect(( await load( '/news/oven', guest )).status ).toBe( 404 )
    // A cached page is the same for everyone. The browser then asks for the drafts, as the list above.
    expect( await ( await load( '/news', guest )).text()).not.toMatch( /Cold hours|alchemy-preview/ )
    // Nobody else sees any of it, also right after
    expect( await getTitles()).toEqual([ 'Winter hours', 'New oven' ])
    expect( await ( await load( '/news' )).text()).not.toContain( 'Cold hours' )
    expect(( await load( '/news/nov-leb' )).status ).toBe( 404 )
  })
  it( 'opens a hidden page, and lists it only once it is turned on', async () => {
    await succeed( change( WINTER, 'published', false, true ))
    const guest = await visit()
    expect(( await load( '/news/winter', guest )).status ).toBe( 200 )
    expect( await getTitles( guest )).toEqual([ 'New oven' ])
    expect( await getTitles()).toEqual([ 'Winter hours', 'New oven' ])
  })
  it( 'shows uploads that are not published', async () => {
    const response = await fetch( `${server.url}/api/_alchemy/image`, { method: 'POST', body: new Uint8Array( await createPhoto()), headers: { cookie: ana, origin: server.url } })
    const { path } = await response.json()
    const own      = await load( path, await visit())
    expect([ own.status, own.headers.get( 'cache-control' ) ]).toEqual([ 200, 'private, no-store' ])
    expect(( await load( path )).status ).toBe( 404 )
  })
  it( 'allows no changes, and none of what editors see', async () => {
    const guest = await visit()
    const items = ( await readFile( new URL( '../../src/module.ts', import.meta.url ), 'utf8' )).matchAll( /route: '\/api\/_alchemy\/([^']+)', method: '(\w+)'/g )
    // What everyone may ask for, how someone signs in or leaves, and what production doesn't have
    // Assistants are tried in their own test, as this site has none
    const open  = [ 'connections', 'assistant-token', 'assistant-end', 'document', 'documents', 'session', 'preview', 'logout', 'local-login', 'google/login', 'google/callback', 'github/login', 'github/callback' ]
    const tried = []
    for ( const [ , path, method ] of items ) {
      if ( open.includes( path! ))
        continue
      const response = method === 'get' ? await load( `/api/_alchemy/${path}`, guest ) : await send( method!.toUpperCase(), path!, {}, guest )
      expect( response.status, `${method} ${path}` ).toBe( 401 )
      tried.push( path )
    }
    expect( tried.length ).toBeGreaterThan( 20 )
    expect( await ( await load( '/api/_alchemy/session', guest )).json()).toMatchObject({ editor: null })
    // The key is not a session either
    const key = guest.match( /alchemy-preview=([^;]+)/ )![1]
    expect(( await load( '/api/_alchemy/drafts', `alchemy-session=${key}; alchemy-editor=1` )).status ).toBe( 401 )
  })
  it( 'ends for everyone once it is withdrawn, and a new one has another key', async () => {
    await succeed( change( WINTER, 'title', 'Cold hours', 'Winter hours' ))
    const { key }    = await share()
    const { cookie } = await open( key )
    expect( await getTitles( cookie )).toContain( 'Cold hours' )
    expect( await succeed( send( 'DELETE', 'preview-link', {}))).toEqual({ link: null })
    expect( await getTitles( cookie )).toContain( 'Winter hours' )
    const { response, cookies } = await open( key )
    expect([ response.status, cookies ]).toEqual([ 410, [] ])
    expect( await response.text()).toContain( 'This preview has ended' )
    const state = await load( '/api/_alchemy/preview', cookie )
    expect( await state.json()).toEqual({ isPreview: false })
    expect( state.headers.getSetCookie().map( item => item.split( ';' )[0] )).toEqual([ 'alchemy-preview=', 'alchemy-previewing=' ])
    expect(( await share()).key ).not.toBe( key )
  })
  it( 'ends after its time, and when its editor may no longer edit', async () => {
    await succeed( change( WINTER, 'title', 'Cold hours', 'Winter hours' ))
    const cookie = await visit()
    const expire = ( moment: number ) => { const opened = new DatabaseSync( database ); opened.prepare( 'UPDATE previews SET expires_at = ?' ).run( moment ); opened.close() }
    expire( Date.now() - 1 )
    expect( await getTitles( cookie )).toContain( 'Winter hours' )
    expect( await ( await load( '/api/_alchemy/preview-link', ana )).json()).toEqual({ link: null })
    expire( Date.now() + 60_000 )
    expect( await getTitles( cookie )).toContain( 'Cold hours' )
    await server.stop()
    server = await startSite( site.folder, 'production', { ...googleSettings, ...github.settings, NUXT_ALCHEMY_EDITORS: 'boris@example.com', NUXT_ALCHEMY_GITHUB_FOLDER: 'site', NUXT_ALCHEMY_DATABASE: database })
    expect( await getTitles( cookie )).toContain( 'Winter hours' )
  })
  it( 'can be left, on this site only', async () => {
    const { key }    = await share()
    const { cookie } = await open( key )
    expect(( await send( 'DELETE', 'preview', {}, cookie, 'https://evil.example' )).status ).toBe( 403 )
    const left = await send( 'DELETE', 'preview', {}, cookie )
    expect( left.headers.getSetCookie().map( item => item.split( ';' )[0] )).toEqual([ 'alchemy-preview=', 'alchemy-previewing=' ])
    // For themselves, not for others
    expect(( await open( key )).response.status ).toBe( 302 )
  })
})

describe( 'links to pages', () => {
  it( 'can go to every page, with its title in that language', async () => {
    expect(( await load( '/api/_alchemy/links' )).status ).toBe( 401 )
    await succeed( create())
    await succeed( change( WINTER, 'published', false, true ))
    const pages = await ( await load( '/api/_alchemy/links?locale=mk', ana )).json() as SitePage[]
    expect( pages.toSorted(( a, b ) => a.path.localeCompare( b.path ))).toEqual([
      { path: '/news/nov-leb', title: 'Нов леб' },
      { path: '/news/oven', title: 'New oven' },
      { path: '/news/winter', title: 'Зима', isHidden: true },
      { path: '/story', title: 'About our bakery' }
    ])
  })
  it( 'are refused in a field when they could run code', async () => {
    const link = ( value: string, previous: string | null = null ) => change( 'home/home.yml', 'noticeLink', value, previous, 'home' )
    expect(( await link( 'javascript:alert(1)' )).status ).toBe( 422 )
    expect(( await succeed( link( 'example.com' ))).value ).toBe( 'https://example.com' )
    expect(( await succeed( link( '/news/oven', 'https://example.com' ))).value ).toBe( '/news/oven' )
  })
})

describe( 'a deploy', () => {
  const describeFresh = async () => {
    const html = await ( await load( '/news/nov-leb' )).text()
    const [ item ] = await getList()
    return { item, main: html.match( /<main[^]*<\/main>/ )![0] }
  }
  it( 'takes over from the database, and frees the address of a deleted page', async () => {
    await succeed( create())
    await succeed( remove( WINTER ))
    await publish()
    expect( countPublished()).toBe( 2 )
    const before = await describeFresh()
    // An older build, started late, changes nothing
    await server.stop()
    await start( site.folder, { NUXT_ALCHEMY_COMMIT: github.getHead().parents[0]! })
    expect( await getTitles()).toEqual([ 'Нов леб', 'New oven' ])
    await server.stop()
    await start( newer.folder, { NUXT_ALCHEMY_COMMIT: github.getHead().sha })
    await expect.poll( countPublished, { timeout: 10_000 }).toBe( 0 )
    // Nuxt Content makes the same of the file as Alchemy did
    expect( await describeFresh()).toEqual( before )
    expect( await getTitles()).toEqual([ 'Нов леб', 'New oven' ])
    expect(( await load( '/news/winter' )).status ).toBe( 404 )
    await succeed( create( 'winter', 'Winter again' ))
  })
  it( 'is noticed for a new page when the build does not say which commit it is', async () => {
    await succeed( create())
    await publish()
    await server.stop()
    await start( newer.folder, { NUXT_ALCHEMY_COMMIT: '' })
    expect(( await load( '/news/nov-leb' )).status ).toBe( 200 )
    expect( await getTitles()).toEqual([ 'Нов леб', 'New oven' ])
    expect( countPublished()).toBe( 0 )
  })
})

describe( 'the history of pages', () => {
  const getVersion = async () => ( await ( await load( '/api/_alchemy/history', ana )).json()).entries[0].version as string
  const getChanges = async ( version: string ) => await ( await load( `/api/_alchemy/changes?version=${version}`, ana )).json()
  const restore    = async ( version: string, isConfirmed = false ) => send( 'POST', 'restore', { version, changes: await getChanges( version ), isConfirmed })

  it( 'deletes an added page again', async () => {
    await succeed( create())
    await publish()
    const version = await getVersion()
    expect( await getChanges( version )).toMatchObject([{ id: FRESH, field: '$page', value: { action: 'create', title: 'Нов леб' } }])
    await succeed( restore( version ))
    expect( await getDrafts()).toMatchObject([{ id: FRESH, value: { action: 'delete' } }])
    expect( await getChanges( version )).toMatchObject([{ state: 'undone' }])
    await publish()
    expect( github.getFiles()[files.fresh] ).toBeUndefined()
  })
  it( 'brings a deleted page back with its translation, once the site is built without it', async () => {
    await succeed( remove( WINTER ))
    await publish()
    const version = await getVersion()
    const [ change, ...others ] = await getChanges( version )
    expect( change ).toMatchObject({ id: WINTER, field: '$page', value: { action: 'delete', title: 'Winter hours' } })
    expect( others ).toEqual([])
    const early = await restore( version )
    expect( early.status ).toBe( 409 )
    expect(( await early.json()).message ).toContain( 'Try again in a few minutes' )
    await server.stop()
    await start( newer.folder )
    await succeed( restore( version ))
    expect( await getTitles( ana )).toContain( 'Winter hours' )
    expect( await getTitles()).not.toContain( 'Winter hours' )
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[files.winter] ).toBe( original[files.winter] )
    expect( github.getFiles()[files.winterMk] ).toMatch( /title: Зима\n[^]*Отвораме во осум\./ )
    expect( await ( await load( '/mk/news/winter' )).text()).toContain( 'Отвораме во осум' )
  })
})
