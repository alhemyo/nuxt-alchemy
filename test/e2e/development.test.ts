import { rm, readFile, writeFile } from 'node:fs/promises'
import { stringify } from 'yaml'
import { createPicture } from '../images'
import { startSite, createSite, addLanguages } from './site'
import { it, vi, expect, afterAll, beforeAll } from 'vitest'

import type { EditableText } from '../../src/runtime/types'

let site: Awaited<ReturnType<typeof createSite>>
let server: Awaited<ReturnType<typeof startSite>>

const change = { id: 'home/home.yml', field: 'hero.title', value: 'Fresh at seven', previous: 'Bread worth getting up for', collection: 'home' }

function patch( body: object, origin = server.url ) {
  return fetch( `${server.url}/api/_alchemy/field`, { method: 'PATCH', body: JSON.stringify( body ), headers: { origin, 'content-type': 'application/json' } })
}

beforeAll( async () => {
  site   = await createSite( 'development' )
  await addLanguages( site.folder )
  server = await startSite( site.folder, 'dev' )
})

afterAll( async () => {
  await server?.stop()
  await site?.remove()
})

it( 'renders the same tags as in production', async () => {
  expect( await ( await fetch( server.url )).text()).toContain( '<p class="eyebrow">Neighbourhood bakery</p>' )
})

it( 'refuses other sites, incomplete changes and invalid text', async () => {
  expect(( await patch( change, 'https://evil.example' )).status ).toBe( 403 )
  expect(( await patch({ ...change, value: [] })).status ).toBe( 400 )
  expect(( await patch({ ...change, value: 1 })).status ).toBe( 422 )
  const tooLong = await patch({ ...change, value: 'x'.repeat( 61 ) })
  expect( tooLong.status ).toBe( 422 )
  expect(( await tooLong.json()).message ).toBe( 'Too long. Use at most 60 characters.' )
})

it( 'saves to the file and renders the new text on the server', async () => {
  const before   = await readFile( `${site.folder}/content/home.yml`, 'utf8' )
  const response = await patch( change )
  expect( await response.json()).toEqual({ value: 'Fresh at seven', target: 'file', revert: expect.any( String ) })
  expect( await readFile( `${site.folder}/content/home.yml`, 'utf8' )).toBe( before.replace( change.previous, change.value ))
  await vi.waitFor( async () => {
    expect( await ( await fetch( server.url )).text()).toContain( '<h1>Fresh at seven</h1>' )
  }, { timeout: 10_000, interval: 200 })
})

it( 'saves other types to the file, without quotes and with comments kept', async () => {
  const before = await readFile( `${site.folder}/content/site.yml`, 'utf8' )
  const setting = { id: 'site/site.yml', collection: 'site' }
  expect(( await patch({ ...setting, field: 'seats', value: 0, previous: 12 })).status ).toBe( 200 )
  expect(( await patch({ ...setting, field: 'isBooking', value: false, previous: true })).status ).toBe( 200 )
  expect(( await patch({ ...setting, field: 'courseStart', value: '2027-04-02', previous: '2027-03-01' })).status ).toBe( 200 )
  expect( await readFile( `${site.folder}/content/site.yml`, 'utf8' )).toBe( before.replace( '12 #', '0 #' ).replace( 'true', 'false' ).replace( '2027-03-01', '2027-04-02' ))
  await vi.waitFor( async () => {
    const html = ( await ( await fetch( server.url )).text()).replace( /<!--.*?-->/g, '' )
    for ( const text of [ 'Starts on 2 April 2027', '0 seats left', 'Call us to book' ])
      expect( html ).toContain( text )
  }, { timeout: 10_000, interval: 200 })
})

it( 'undoes a change in the file, unless it was changed again', async () => {
  const file  = `${site.folder}/content/home.yml`
  const undo  = ( key: string ) => fetch( `${server.url}/api/_alchemy/undo`, { method: 'POST', body: JSON.stringify({ key }), headers: { 'origin': server.url, 'content-type': 'application/json' } })
  const hours = { id: 'home/home.yml', field: 'visit.hours', collection: 'home' }
  const before     = await readFile( file, 'utf8' )
  const { revert } = await ( await patch({ ...hours, value: 'Daily', previous: 'Tuesday to Sunday' })).json()
  const after      = await readFile( file, 'utf8' )
  const redo       = await ( await undo( revert )).json()
  expect( await readFile( file, 'utf8' )).toBe( before )
  // By then, the server started again because of the changed file, and still knows the change
  await new Promise( done => setTimeout( done, 3000 ))
  const again = await ( await undo( redo.revert )).json()
  expect( await readFile( file, 'utf8' )).toBe( after )
  await writeFile( file, `${after}# Mine\n` )
  expect(( await undo( again.revert )).status ).toBe( 409 )
  expect( await readFile( file, 'utf8' )).toBe( `${after}# Mine\n` )
  await writeFile( file, before )
})

it( 'adds missing fields to the file', async () => {
  const before = await readFile( `${site.folder}/content/home.yml`, 'utf8' )
  const notice = { id: 'home/home.yml', field: 'notice', collection: 'home' }
  expect(( await patch({ ...notice, value: 'Bring an apron', previous: null })).status ).toBe( 200 )
  expect( await readFile( `${site.folder}/content/home.yml`, 'utf8' )).toBe( `${before}notice: Bring an apron\n` )
  expect(( await patch({ ...notice, value: 'Late', previous: null })).status ).toBe( 409 )
  await vi.waitFor( async () => {
    expect( await ( await fetch( server.url )).text()).toContain( '<p class="notice">Bring an apron</p>' )
  }, { timeout: 10_000, interval: 200 })
})

it( 'changes lists and removes values in the file, with comments kept', async () => {
  const home = { id: 'home/home.yml', field: 'faq', collection: 'home' }
  const send = async ( change: object ) => {
    const response = await fetch( `${server.url}/api/_alchemy/list`, { method: 'PATCH', body: JSON.stringify({ ...home, ...change }), headers: { 'origin': server.url, 'content-type': 'application/json' } })
    const { undo, value } = await response.json()
    return Object.assign( value as { id: string }[], { undo: undo as string })
  }
  expect(( await patch({ ...home, field: 'faq.item-2.updated', value: null, previous: '2026-12-01' })).status ).toBe( 200 )
  await send({ action: 'move', item: 'item-2', before: 'item-1' })
  // A random id can look like a number, and then gets quotes
  const items = await send({ action: 'add', value: { question: 'New?', answer: 'One\nTwo' } })
  const file  = await readFile( `${site.folder}/content/home.yml`, 'utf8' )
  expect( file.slice( file.indexOf( 'faq:' ), file.indexOf( 'topics:' ))).toBe( `faq:
  - question: Order ahead?
    answer: By phone.
    id: item-2
  # Asked daily
  - question: Gluten-free?
    answer: Not yet.
    id: item-1
  - id: ${stringify( items[2]!.id ).trim()}
    question: New?
    answer: |-
      One
      Two
` )
  const { undo } = await send({ action: 'remove', item: 'item-1' })
  const without  = await readFile( `${site.folder}/content/home.yml`, 'utf8' )
  expect( without ).not.toMatch( /Asked daily|Gluten/ )
  expect(( await send({ action: 'restore', item: undo })).map( item => item.id )).toEqual([ 'item-2', 'item-1', items[2]!.id ])
  expect( await readFile( `${site.folder}/content/home.yml`, 'utf8' )).toContain( 'question: Gluten-free?' )
  await send({ action: 'remove', item: 'item-1' })
  expect( await readFile( `${site.folder}/content/home.yml`, 'utf8' )).toBe( without )
  await vi.waitFor( async () => {
    expect( await ( await fetch( server.url )).text()).toContain( '<h3>New?</h3>' )
  }, { timeout: 10_000, interval: 200 })
})

it( 'creates the file for the first translation of a page', async () => {
  const late = { id: 'late_mk/mk/late.yml', collection: 'late_mk' }
  const file = `${site.folder}/content/mk/late.yml`
  expect(( await patch({ ...late, id: 'late_mk/mk/../../x.yml', field: 'title', value: 'x', previous: null })).status ).toBe( 404 )
  const [ title, text ] = await Promise.all([
    patch({ ...late, field: 'title', value: 'Доцна', previous: null }),
    patch({ ...late, field: 'text', value: 'До десет', previous: null })
  ])
  expect([ title.status, text.status ]).toEqual([ 200, 200 ])
  expect(( await readFile( file, 'utf8' )).trim().split( '\n' ).sort()).toEqual([ 'text: До десет', 'title: Доцна' ])
  await vi.waitFor( async () => {
    expect( await ( await fetch( `${server.url}/api/_alchemy/document?collection=late&locale=mk` )).json()).toMatchObject({ title: 'Доцна', text: 'До десет' })
  }, { timeout: 10_000, interval: 200 })
})

it( 'adds the translation of a list item to the file', async () => {
  const file = `${site.folder}/content/mk/home.yml`
  const mk   = { id: 'home_mk/mk/home.yml', collection: 'home_mk', previous: null }
  expect(( await patch({ ...mk, field: 'topics.oven.name', value: 'Печка' })).status ).toBe( 200 )
  expect(( await patch({ ...mk, field: 'topics.none.name', value: 'x' })).status ).toBe( 409 )
  expect( await readFile( file, 'utf8' )).toContain( 'topics:\n  - id: rye\n    name: \'Рж\'\n  - id: oven\n    name: Печка\n' )
  expect(( await patch({ ...mk, field: 'topics.oven.name', value: 'Фурна', previous: 'Печка' })).status ).toBe( 200 )
  expect( await readFile( file, 'utf8' )).toContain( 'name: Фурна' )
})

it( 'saves a text to the file, and leaves the lines nobody changed alone', async () => {
  const file   = `${site.folder}/content/story.md`
  const before = await readFile( file, 'utf8' )
  const page   = { id: 'story/story.md', field: 'body', collection: 'story' }
  const { doc, version } = await ( await fetch( `${server.url}/api/_alchemy/text?${new URLSearchParams( page )}` )).json() as EditableText
  const content = JSON.parse( JSON.stringify( doc ).replace( 'Come by any morning.', 'Come by at seven.' ))
  const send    = ( origin = server.url ) => fetch( `${server.url}/api/_alchemy/text`, {
    method:  'PATCH',
    body:    JSON.stringify({ ...page, content, version }),
    headers: { origin, 'content-type': 'application/json' }
  })
  expect(( await send( 'https://evil.example' )).status ).toBe( 403 )
  expect( await ( await send()).json()).toMatchObject({ target: 'file' })
  expect( await readFile( file, 'utf8' )).toBe( before.replace( 'Come by any morning.', 'Come by at seven.' ))
  expect(( await send()).status ).toBe( 409 )
  await vi.waitFor( async () => {
    const html = ( await ( await fetch( `${server.url}/story` )).text()).replace( /<!--.*?-->/g, '' )
    expect( html ).toContain( '<p>Come by at seven.</p>' )
  }, { timeout: 10_000, interval: 200 })
})

it( 'writes an image into the public folder and its path into the file', async () => {
  const body = new Uint8Array( await createPicture().png().toBuffer())
  const post = ( origin: string ) => fetch( `${server.url}/api/_alchemy/image`, { method: 'POST', body, headers: { origin } })
  expect(( await post( 'https://evil.example' )).status ).toBe( 403 )
  const { path } = await ( await post( server.url )).json() as { path: string }
  expect(( await readFile( `${site.folder}/public${path}` )).toString( 'latin1', 8, 12 )).toBe( 'WEBP' )
  await vi.waitFor( async () => expect(( await fetch( server.url + path )).status ).toBe( 200 ), { timeout: 5_000 })
  expect( await ( await fetch( `${server.url}/api/_alchemy/images` )).json()).toContainEqual({ path, uses: [], isDraft: false, canDelete: true })
  expect(( await patch({ ...change, field: 'hero.photo', value: path, previous: null })).status ).toBe( 200 )
  expect( await readFile( `${site.folder}/content/home.yml`, 'utf8' )).toContain( `photo: ${path}` )
  const remove = ( image: string ) => fetch( `${server.url}/api/_alchemy/image`, { method: 'DELETE', body: JSON.stringify({ path: image }), headers: { 'origin': server.url, 'content-type': 'application/json' } })
  expect(( await remove( path )).status ).toBe( 409 )
  expect(( await remove( '/loaf.svg' )).status ).toBe( 404 )
  const other = await ( await fetch( `${server.url}/api/_alchemy/image`, { method: 'POST', body: new Uint8Array( await createPicture( '#abcdef' ).png().toBuffer()), headers: { origin: server.url } })).json() as { path: string }
  // The code of a page counts too
  await writeFile( `${site.folder}/shown.ts`, `export const shown = '${other.path}'` )
  expect(( await remove( other.path )).status ).toBe( 409 )
  await rm( `${site.folder}/shown.ts` )
  expect(( await remove( other.path )).status ).toBe( 200 )
  await expect( readFile( `${site.folder}/public${other.path}` )).rejects.toThrow()
  await readFile( `${site.folder}/public${path}` )
})

it( 'writes a file into the public folder and its path into the content', async () => {
  const post = ( origin: string ) => fetch( `${server.url}/api/_alchemy/file?name=../Prices.pdf`, { method: 'POST', body: '%PDF-1.7', headers: { origin } })
  expect(( await post( 'https://evil.example' )).status ).toBe( 403 )
  const { path } = await ( await post( server.url )).json() as { path: string }
  expect( path ).toMatch( /^\/files\/[0-9a-f]{16}\/prices\.pdf$/ )
  expect( await readFile( `${site.folder}/public${path}`, 'utf8' )).toBe( '%PDF-1.7' )
  expect(( await patch({ ...change, field: 'prices', value: path, previous: null })).status ).toBe( 200 )
  expect( await readFile( `${site.folder}/content/home.yml`, 'utf8' )).toContain( `prices: ${path}` )
})

it( 'saves a draft instead once signed in, and leaves the file alone', async () => {
  const before = await readFile( `${site.folder}/content/home.yml`, 'utf8' )
  const login  = await fetch( `${server.url}/api/_alchemy/local-login`, { method: 'POST', redirect: 'manual', headers: { origin: server.url } })
  const cookie = login.headers.getSetCookie().map( item => item.split( ';' )[0] ).join( '; ' )
  const saved  = await fetch( `${server.url}/api/_alchemy/field`, {
    method:  'PATCH',
    body:    JSON.stringify({ ...change, field: 'visit.title', value: 'Drop in', previous: 'Come by' }),
    headers: { cookie, 'origin': server.url, 'content-type': 'application/json' }
  })
  expect( await saved.json()).toEqual({ value: 'Drop in', target: 'draft', revert: expect.any( String ) })
  expect( await readFile( `${site.folder}/content/home.yml`, 'utf8' )).toBe( before )
  expect( await ( await fetch( server.url, { headers: { cookie } })).text()).toContain( '<h2>Drop in</h2>' )
  expect( await ( await fetch( server.url )).text()).toContain( '<h2>Come by</h2>' )
})

it( 'refuses changes and sign-ins from another computer', async () => {
  const send = ( path: string, method: string, forwarded: string ) => fetch( `${server.url}/api/_alchemy/${path}`, {
    method,
    body:     '{}',
    headers:  { 'origin': server.url, 'content-type': 'application/json', 'x-forwarded-for': forwarded },
    redirect: 'manual'
  })
  for ( const forwarded of [ '192.168.1.20', '127.0.0.1, 192.168.1.20', '192.168.1.20, 127.0.0.1' ]) {
    for ( const [ path, method ] of [[ 'local-login', 'POST' ], [ 'field', 'PATCH' ], [ 'list', 'PATCH' ], [ 'text', 'PATCH' ], [ 'file', 'POST' ], [ 'image', 'POST' ], [ 'image', 'DELETE' ], [ 'file', 'DELETE' ]] as const )
      expect(( await send( path, method, forwarded )).status ).toBe( 403 )
  }
})

it( 'adds, copies and deletes the files of a page', async () => {
  const send = ( method: string, body: object, origin = server.url ) => fetch( `${server.url}/api/_alchemy/page`, { method, body: JSON.stringify({ collection: 'news', ...body }), headers: { origin, 'content-type': 'application/json' } })
  const read = ( name: string ) => readFile( `${site.folder}/content/${name}`, 'utf8' ).catch(() => null )
  const waitFor = ( path: string, status: number ) => vi.waitFor( async () => expect(( await fetch( server.url + path )).status ).toBe( status ), { timeout: 10_000, interval: 200 })
  const page = { slug: 'fresh', values: { title: 'Fresh', date: '2026-12-20' } }
  expect(( await send( 'POST', page, 'https://evil.example' )).status ).toBe( 403 )
  expect( await ( await send( 'POST', page )).json()).toEqual({ id: 'news/news/fresh.md', path: '/news/fresh', locale: 'en', target: 'file', collection: 'news' })
  expect(( await send( 'POST', page )).status ).toBe( 422 )
  expect( await read( 'news/fresh.md' )).toBe( '---\ntitle: Fresh\ndate: 2026-12-20\n---\n\n' )
  await waitFor( '/news/fresh', 200 )
  expect(( await send( 'POST', { copy: 'news/news/winter.md', slug: 'copy', title: 'Copy' })).status ).toBe( 200 )
  expect( await read( 'news/copy.md' )).toBe(( await read( 'news/winter.md' ))!.replace( 'Winter hours', 'Copy' ))
  expect(( await send( 'DELETE', { id: 'news/news/winter.md' }, 'https://evil.example' )).status ).toBe( 403 )
  expect( await ( await send( 'DELETE', { id: 'news/news/winter.md' })).json()).toEqual({ target: 'file' })
  expect([ await read( 'news/winter.md' ), await read( 'mk/news/winter.md' ) ]).toEqual([ null, null ])
  await waitFor( '/news/winter', 404 )
})

it( 'renames the files of a page, and links to it', async () => {
  const send = ( path: string, method: string, body: object, origin = server.url ) => fetch( `${server.url}/api/_alchemy/${path}`, { method, body: JSON.stringify( body ), headers: { origin, 'content-type': 'application/json' } })
  const read = ( name: string ) => readFile( `${site.folder}/content/${name}`, 'utf8' ).catch(() => null )
  const move = ( id: string, slug: string, origin?: string ) => send( 'page', 'PATCH', { id, slug, collection: 'news' }, origin )
  const before = ( await read( 'news/oven.md' ))!
  await writeFile( `${site.folder}/content/story.md`, `${( await read( 'story.md' ))!}\nSee [the oven](/news/oven).\n` )
  await vi.waitFor( async () => expect( await ( await fetch( `${server.url}/story` )).text()).toContain( 'the oven' ), { timeout: 10_000, interval: 200 })
  expect(( await move( 'news/news/oven.md', 'stove', 'https://evil.example' )).status ).toBe( 403 )
  expect( await ( await move( 'news/news/oven.md', 'stove' )).json()).toMatchObject({ id: 'news/news/stove.md', path: '/news/stove', target: 'file', isMoved: true })
  expect( await read( 'news/oven.md' )).toBeNull()
  expect( await read( 'news/stove.md' )).toBe( before.replace( 'More room.\n', 'More room.\noldAddresses:\n  - oven\n' ))
  expect( await read( 'story.md' )).toContain( '[the oven](/news/stove)' )
  await vi.waitFor( async () => {
    const response = await fetch( `${server.url}/news/oven`, { redirect: 'manual' })
    expect([ response.status, response.headers.get( 'location' ) ]).toEqual([ 301, '/news/stove' ])
  }, { timeout: 10_000, interval: 200 })
})
