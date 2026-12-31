import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { DatabaseSync } from 'node:sqlite'
import { startGitHub } from './fake-github'
import { createPicture } from '../images'
import { googleSettings, signIn } from './browser'
import { buildSite, startSite, createSite, readContent, addLanguages } from './site'
import { it, vi, expect, afterAll, describe, afterEach, beforeAll, beforeEach } from 'vitest'

import type { Draft, PublishRequest } from '../../src/runtime/types'

const TITLE = 'Bread worth getting up for'

/** Uploads that are in the build. The code of a page names the second one. */

const [ BUILT, FIXED ] = [ '0123456789abcdef-8x8.webp', 'fedcba9876543210-8x8.webp' ]

let site: Awaited<ReturnType<typeof createSite>>
let newer: Awaited<ReturnType<typeof createSite>>
let server: Awaited<ReturnType<typeof startSite>>
let github: Awaited<ReturnType<typeof startGitHub>>
let original: Record<string, string>
let ana: string
let boris: string
let database: string

function getText( path: string, cookie = '' ) {
  return fetch( server.url + path, { headers: { cookie } }).then( response => response.text())
}

function send( method: string, path: string, body: object, cookie = ana, origin = server.url ) {
  return fetch( `${server.url}/api/_alchemy/${path}`, { method, body: JSON.stringify( body ), headers: { cookie, origin, 'content-type': 'application/json' } })
}

async function save( collection: string, field: string, value: unknown, cookie = ana ) {
  const file     = collection.endsWith( '_mk' ) ? `mk/${collection.slice( 0, -3 )}` : collection
  const document = await ( await fetch( `${server.url}/api/_alchemy/document?collection=${collection}`, { headers: { cookie } })).json().catch(() => ({}))
  // A field that isn't translated yet shows the original, but has nothing stored
  const previous = document.$alchemy?.missing?.includes( field ) ? null : field.split( '.' ).reduce(( part, key ) => part?.[key], document ) ?? null
  const response = await send( 'PATCH', 'field', { id: `${collection}/${file}.yml`, field, value, previous, collection }, cookie )
  expect( response.status, await response.clone().text()).toBe( 200 )
}

/** Uploads a picture like the editor does. */

async function upload( color: string, query = '' ) {
  const body     = new Uint8Array( await createPicture( color, 640, 480 ).png().toBuffer())
  const response = await fetch( `${server.url}/api/_alchemy/image${query}`, { method: 'POST', body, headers: { cookie: ana, origin: server.url } })
  return ( await response.json()).path as string
}

const MESSAGE = 'New texts'

async function getDrafts() {
  return await ( await fetch( `${server.url}/api/_alchemy/drafts`, { headers: { cookie: ana } })).json() as Draft[]
}

async function publish( override: Partial<PublishRequest> = {}, cookie = ana, filter: ( draft: Draft ) => boolean = () => true ) {
  const drafts   = ( await getDrafts()).filter( filter ).map(({ id, field, updatedAt, collection }) => ({ id, field, updatedAt, collection, ...override }))
  const response = await send( 'POST', 'publish', { drafts, message: MESSAGE }, cookie )
  return { status: response.status, body: await response.json() }
}

function runInDatabase( sql: string, ...values: string[] ) {
  const opened = new DatabaseSync( database )
  const rows   = opened.prepare( sql ).all( ...values )
  opened.close()
  return rows
}

function countPublished() {
  return runInDatabase( 'SELECT field FROM published' ).length
}

beforeAll( async () => {
  site = await createSite( 'publishing' )
  await cp( `${site.folder}/app/pages/index.vue`, `${site.folder}/app/pages/cached.vue` )
  await addLanguages( site.folder )
  await mkdir( `${site.folder}/public/images`, { recursive: true })
  await Promise.all([ BUILT, FIXED ].map( name => writeFile( `${site.folder}/public/images/${name}`, name )))
  await writeFile( `${site.folder}/app/shown.ts`, `export const shown = '/images/${FIXED}'` )
  const config = await readFile( `${site.folder}/nuxt.config.ts`, 'utf8' )
  await writeFile( `${site.folder}/nuxt.config.ts`, config.replace( 'defineNuxtConfig({', 'defineNuxtConfig({\n  routeRules: { \'/cached\': { swr: 3600 } },' ))
  original = await readContent( site.folder )
  // What a deploy after a publication would build, with one value a developer changed since
  newer = await createSite( 'publishing-newer' )
  await writeFile( `${newer.folder}/content/home.yml`, original['site/content/home.yml']!.replace( TITLE, 'Published' ))
  await writeFile( `${newer.folder}/content/site.yml`, original['site/content/site.yml']!.replace( 'seats: 12', 'seats: 7' ))
  await Promise.all([ buildSite( site.folder ), buildSite( newer.folder ) ])
})

beforeEach( async () => {
  github = await startGitHub( original )
  database = `${site.folder}/.data/${crypto.randomUUID()}.sqlite`
  server = await startSite( site.folder, 'production', { ...googleSettings, ...github.settings, NUXT_ALCHEMY_GITHUB_FOLDER: 'site', NUXT_ALCHEMY_DATABASE: database })
  ana    = ( await signIn( server.url, 'ana@example.com' )).cookie
  boris  = ( await signIn( server.url, 'boris@example.com' )).cookie
})

afterEach( async () => {
  await server.stop()
  await github.stop()
})

afterAll(() => Promise.all([ site?.remove(), newer?.remove() ]))

describe( 'publishing', () => {
  it( 'puts all drafts into one commit and on the site at once', async () => {
    expect( await getText( '/cached' )).toContain( TITLE )
    const first = github.getHead().sha
    await save( 'home', 'hero.title', 'Fresh "bread"' )
    await save( 'site', 'seats', 3, boris )
    await save( 'site', 'courseStart', '2027-04-02' )
    await send( 'PATCH', 'list', { id: 'home/home.yml', collection: 'home', field: 'faq', action: 'move', item: 'item-2', before: 'item-1' })
    expect( await getText( '/' )).toContain( TITLE )
    expect( await publish()).toMatchObject({ status: 200 })
    const files = github.getFiles()
    expect( files['site/content/site.yml'] ).toBe( original['site/content/site.yml']!.replace( 'seats: 12', 'seats: 3' ).replace( '2027-03-01', '2027-04-02' ))
    expect( files['site/content/home.yml'] ).toMatch( /^# Text for the homepage\n/ )
    expect( files['site/content/home.yml'] ).toContain( '# usually around noon' )
    expect( files['site/content/home.yml'] ).toContain( 'Fresh "bread"' )
    const { message, parents } = github.getHead()
    expect( parents ).toEqual([ first ])
    expect( message ).toMatch( /^content: New texts\n\n- / )
    expect( message ).toContain( '- Hero, title (home/home.yml)' )
    expect( message ).toContain( 'Published by ana' )
    expect( message ).not.toContain( '@' )
    for ( const path of [ '/', '/cached' ]) {
      const html = await getText( path )
      expect( html.match( /<h1[^]*?<\/h1>/ )?.[0] ).toBe( '<h1>Fresh &quot;bread&quot;</h1>' )
      expect( html ).toContain( '3 seats left' )
      expect( html ).not.toMatch( /\$alchemy|alchemy-editor/ )
      expect( html.indexOf( 'Order ahead?' )).toBeLessThan( html.indexOf( 'Gluten-free?' ))
    }
    expect( await getDrafts()).toEqual([])
  })
  it( 'can leave some drafts out, also in the same file, and publish them later', async () => {
    await save( 'home', 'hero.title', 'Fresh bread' )
    await save( 'home', 'hero.lead', 'Not finished', boris )
    await save( 'site', 'seats', 3, boris )
    expect( await publish({}, ana, draft => Boolean( draft.isOwn ))).toMatchObject({ status: 200, body: { published: 1 } })
    expect( github.getFiles()['site/content/home.yml'] ).toContain( 'Fresh bread' )
    expect( github.getFiles()['site/content/home.yml'] ).not.toContain( 'Not finished' )
    expect( github.getFiles()['site/content/site.yml'] ).toBe( original['site/content/site.yml'] )
    const html = await getText( '/' )
    expect( html ).toContain( 'Fresh bread' )
    expect( html ).not.toContain( 'Not finished' )
    expect( await getText( '/', ana )).toContain( 'Not finished' )
    expect(( await getDrafts()).map( draft => draft.field ).sort()).toEqual([ 'hero.lead', 'seats' ])
    expect( await publish()).toMatchObject({ status: 200, body: { published: 2 } })
    expect( github.getFiles()['site/content/home.yml'] ).toMatch( /Fresh bread[^]*Not finished/ )
  })
  it( 'tells editors which drafts are theirs, without the addresses of others', async () => {
    await save( 'home', 'hero.title', 'Fresh bread' )
    await save( 'site', 'seats', 3, boris )
    const drafts = await getDrafts()
    expect( Object.fromEntries( drafts.map( draft => [ draft.field, draft.isOwn ]))).toEqual({ 'hero.title': true, 'seats': false })
    expect( JSON.stringify( drafts )).not.toContain( '@example.com' )
    // A picture stays with someone's drafts after they sign out
    const picture = 'https://lh3.googleusercontent.com/a/x=s96-c'
    const { cookie } = await signIn( server.url, 'boris@example.com', { claims: { picture } })
    await send( 'POST', 'logout', {}, cookie )
    expect(( await getDrafts()).map( draft => [ draft.field, draft.editorPicture ])).toEqual([[ 'seats', picture ], [ 'hero.title', undefined ]])
  })
  it( 'adds the images it needs to the same commit, and shows them until a build has them', async () => {
    const [ path, unused ] = [ await upload( '#a1b2c3' ), await upload( '#c3b2a1' ) ]
    const first = github.getHead().sha
    await save( 'home', 'hero.photo', path )
    await save( 'home', 'hero.photoAlt', 'Loaf' )
    const draft = Buffer.from( await ( await fetch( server.url + path, { headers: { cookie: ana } })).arrayBuffer())
    expect( await publish()).toMatchObject({ status: 200 })
    const files = github.getFiles()
    expect( github.getHead().parents ).toEqual([ first ])
    expect( files[`site/public${path}`] ).toBe( `base64:${draft.toString( 'base64' )}` )
    expect( files[`site/public${unused}`] ).toBeUndefined()
    expect( files['site/content/home.yml'] ).toContain( `photo: ${path}` )
    expect( await getText( '/' )).toContain( `src="${path}" alt="Loaf"` )
    const shown = await fetch( server.url + path )
    expect( shown.headers.get( 'cache-control' )).toBe( 'public, max-age=31536000, immutable' )
    expect( Buffer.from( await shown.arrayBuffer())).toEqual( draft )
    expect(( await fetch( server.url + unused )).status ).toBe( 404 )
    // Used somewhere else later, the image is not sent again
    await save( 'home_mk', 'hero.photo', path )
    const count = github.calls.filter( call => call.path.endsWith( 'git/blobs' )).length
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.calls.filter( call => call.path.endsWith( 'git/blobs' )).length ).toBe( count )
    // A build made from that commit has the file, so the copy in the database goes
    const { sha } = github.getHead()
    await server.stop()
    server = await startSite( site.folder, 'production', { ...googleSettings, ...github.settings, NUXT_ALCHEMY_GITHUB_FOLDER: 'site', NUXT_ALCHEMY_DATABASE: database, NUXT_ALCHEMY_COMMIT: sha })
    await vi.waitFor(() => expect( runInDatabase( 'SELECT version FROM images' )).toMatchObject([{ version: '' }]), { timeout: 10_000 })
  })
  it( 'adds a file to the same commit, and brings it back when its page needs it again', async () => {
    const response = await fetch( `${server.url}/api/_alchemy/file?name=Prices.pdf`, { method: 'POST', body: '%PDF-1.7', headers: { cookie: ana, origin: server.url } })
    const { path } = await response.json() as { path: string }
    await save( 'home', 'prices', path )
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[`site/public${path}`] ).toBe( `base64:${Buffer.from( '%PDF-1.7' ).toString( 'base64' )}` )
    expect( github.getFiles()['site/content/home.yml'] ).toContain( `prices: ${path}` )
    expect( await getText( '/' )).toContain( `href="${path}"` )
    const shown = await fetch( server.url + path )
    expect([ shown.status, shown.headers.get( 'content-type' ), shown.headers.get( 'cache-control' ) ]).toEqual([ 200, 'application/pdf', 'public, max-age=31536000, immutable' ])
    // Taken off the page, and lost here since. Git still has it.
    await save( 'home', 'prices', null )
    expect( await publish()).toMatchObject({ status: 200 })
    runInDatabase( 'DELETE FROM images' )
    expect(( await fetch( server.url + path )).status ).toBe( 404 )
    const version = github.getHead().sha
    const changes = await ( await fetch( `${server.url}/api/_alchemy/changes?version=${version}`, { headers: { cookie: ana } })).json()
    expect(( await send( 'POST', 'restore', { version, changes: changes.map(({ id, field, collection }: Draft ) => ({ id, field, collection })) })).status ).toBe( 200 )
    expect(( await fetch( server.url + path, { headers: { cookie: ana } })).status ).toBe( 200 )
  })
  it( 'keeps images private while GitHub is down', async () => {
    const path = await upload( '#445566' )
    await save( 'home', 'hero.photo', path )
    github.failWhen( call => call.path.endsWith( 'git/blobs' ) ? { status: 500 } : undefined )
    expect(( await publish()).status ).toBe( 502 )
    expect(( await fetch( server.url + path )).status ).toBe( 404 )
    github.failWhen()
    expect(( await publish()).status ).toBe( 200 )
    expect(( await fetch( server.url + path )).status ).toBe( 200 )
  })
  it( 'puts what search engines get into the file of the page', async () => {
    const response = await send( 'PATCH', 'field', { id: 'newsOverview/news-overview.yml', collection: 'newsOverview', field: 'seo.title', value: 'All news', previous: null })
    expect( response.status ).toBe( 200 )
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()['site/content/news-overview.yml'] ).toBe( '# Texts of this page\nseo:\n  title: All news\n' )
    expect( await getText( '/news' )).toContain( '<title>All news</title>' )
  })
  it( 'publishes the picture for shared links as a JPEG, for visitors too', async () => {
    const path = await upload( '#778899', '?for=sharing' )
    await save( 'home', 'seo.image', path )
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[`site/public${path}`] ).toMatch( /^base64:\/9j\// )
    expect( github.getFiles()['site/content/home.yml'] ).toContain( `image: ${path}` )
    expect( await getText( '/' )).toMatch( new RegExp( `<meta property="og:image" content="http[^"]*${path}">` ))
    const shown = await fetch( server.url + path )
    expect([ shown.status, shown.headers.get( 'content-type' ) ]).toEqual([ 200, 'image/jpeg' ])
  })
  it( 'creates the file of a first translation', async () => {
    await save( 'late_mk', 'title', 'Доцна' )
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()['site/content/mk/late.yml'] ).toBe( 'title: Доцна\n' )
    expect( await getText( '/api/_alchemy/document?collection=late_mk' )).toContain( 'Доцна' )
    // Text that isn't translated keeps following the main language
    await save( 'late', 'text', 'Until eleven' )
    expect( await publish()).toMatchObject({ status: 200 })
    expect( await getText( '/api/_alchemy/document?collection=late_mk' )).toContain( 'Until eleven' )
  })
  it( 'adds the translation of a list item to the file, and nothing else', async () => {
    await save( 'home_mk', 'topics.oven.name', 'Печка' )
    await save( 'home_mk', 'faq.item-2.question', 'Нарачка?' )
    expect( await publish()).toMatchObject({ status: 200 })
    const file = github.getFiles()['site/content/mk/home.yml']!
    expect( file ).toContain( '  - id: item-2\n    question: Нарачка?\n' )
    expect( file ).toContain( '  - id: rye\n    name: \'Рж\'\n  - id: oven\n    name: Печка\n' )
    expect( file ).not.toMatch( /By phone|Oven/ )
    const html = await getText( '/mk' )
    expect( html ).toMatch( /Нарачка\?<\/h3><div>By phone\./ )
    expect( html ).toContain( 'Печка' )
  })
  it( 'can be done twice before the next build, and back again', async () => {
    for ( const title of [ 'One', 'Two', TITLE, 'Three' ]) {
      await save( 'home', 'hero.title', title )
      expect( await publish()).toMatchObject({ status: 200, body: { published: 1 } })
      expect( await getText( '/' )).toContain( `<h1>${title}</h1>` )
    }
  })
  it( 'gives way to a build that contains it, or something newer', async () => {
    await save( 'home', 'hero.title', 'Published' )
    await save( 'site', 'seats', 5 )
    await publish()
    expect( github.getFiles()['site/content/home.yml'] ).toBe( await readFile( `${newer.folder}/content/home.yml`, 'utf8' ))
    expect( countPublished()).toBe( 2 )
    await server.stop()
    server = await startSite( newer.folder, 'production', { ...googleSettings, ...github.settings, NUXT_ALCHEMY_DATABASE: database })
    const html = await getText( '/' )
    expect( html ).toContain( '<h1>Published</h1>' )
    expect( html ).toContain( '7 seats left' )
    expect( countPublished()).toBe( 0 )
  })
})

describe( 'a published picture', () => {
  type Image = { path: string, isDraft: boolean, canDelete: boolean }
  const read       = async ( path: string ) => await ( await fetch( `${server.url}/api/_alchemy/${path}`, { headers: { cookie: ana } })).json()
  const findImage  = async ( path: string ) => ( await read( 'images' ) as Image[] ).find( image => image.path === path )
  const remove     = async ( path: string ) => ( await send( 'DELETE', 'image', { path })).status
  const getStatus  = async ( path: string, cookie = '' ) => ( await fetch( server.url + path, { headers: { cookie } })).status
  const getVersion = async () => ( await read( 'history' )).entries[0].version as string
  const getChanges = async ( version: string ) => await read( `changes?version=${version}` ) as { id: string, field: string, state?: string, collection: string }[]
  const restore    = async ( version: string, changes: object[] ) => ( await send( 'POST', 'restore', { version, changes })).status

  it( 'is deleted with the change that replaced it, and comes back when that is undone', async () => {
    const [ path, other ] = [ await upload( '#a1b2c3' ), await upload( '#c3b2a1' ) ]
    await save( 'home', 'hero.photo', path )
    await publish()
    const file = github.getFiles()[`site/public${path}`]
    expect( await findImage( path )).toMatchObject({ isDraft: false, canDelete: false })
    expect( await remove( path )).toBe( 409 )
    await save( 'home', 'hero.photo', other )
    expect( await findImage( path )).toMatchObject({ canDelete: true })
    expect( await remove( path )).toBe( 200 )
    expect( await remove( path )).toBe( 409 )
    expect( await findImage( path )).toBeUndefined()
    expect(( await getDrafts()).map( draft => draft.value )).toEqual([{ path, action: 'delete' }, other ])
    // The site still shows it, so it can't go alone
    const alone = await publish({}, ana, draft => draft.field === '$image' )
    expect( alone ).toMatchObject({ status: 422, body: { data: { issues: [{ field: '$image', message: expect.stringContaining( 'still shows' ) }] } } })
    expect( await getStatus( path )).toBe( 200 )
    expect( await publish()).toMatchObject({ status: 200, body: { published: 2 } })
    expect( github.getFiles()[`site/public${path}`] ).toBeUndefined()
    expect( github.getHead().message ).toContain( `- Delete picture (${path.split( '/' ).at( -1 )})` )
    expect( await getStatus( path, ana )).toBe( 404 )
    const version = await getVersion()
    const changes = await getChanges( version )
    expect( changes.map( change => change.field )).toEqual([ 'hero.photo', '$image' ])
    // Nothing changes while GitHub is down
    github.failWhen( call => call.path.includes( '/contents/' ) ? { status: 500 } : undefined )
    expect( await restore( version, [ changes[0]! ])).toBe( 502 )
    expect( await getDrafts()).toEqual([])
    github.failWhen()
    expect( await restore( version, [ changes[0]! ])).toBe( 200 )
    expect([ await getStatus( path, ana ), await getStatus( path ) ]).toEqual([ 200, 404 ])
    expect(( await getChanges( version )).map( change => change.state )).toEqual([ 'undone', 'undone' ])
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[`site/public${path}`] ).toBe( file )
    expect( await getStatus( path )).toBe( 200 )
  })
  it( 'has the same rules as a published file, which links and texts can lead to', async () => {
    const response = await fetch( `${server.url}/api/_alchemy/file?name=Menu.pdf`, { method: 'POST', body: '%PDF-1.7 menu', headers: { cookie: ana, origin: server.url } })
    const { path } = await response.json() as { path: string }
    const name     = path.replace( '/files/', '' )
    const findFile = async () => ( await read( 'files' ) as Image[] ).find( file => file.path === path )
    expect( await findFile()).toMatchObject({ isDraft: true, canDelete: true })
    await save( 'home', 'noticeLink', path )
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[`site/public${path}`] ).toBeDefined()
    expect( await findFile()).toMatchObject({ uses: [{ name: 'home' }], isDraft: false, canDelete: false })
    expect( await remove( path )).toBe( 409 )
    await save( 'home', 'noticeLink', null )
    expect( await findFile()).toMatchObject({ canDelete: true })
    expect( await remove( path )).toBe( 200 )
    expect( await findFile()).toBeUndefined()
    const alone = await publish({}, ana, draft => draft.field === '$image' )
    expect( alone ).toMatchObject({ status: 422, body: { data: { issues: [{ message: expect.stringContaining( 'still links to this file' ) }] } } })
    expect( await publish()).toMatchObject({ status: 200, body: { published: 2 } })
    expect( github.getFiles()[`site/public${path}`] ).toBeUndefined()
    expect( github.getHead().message ).toContain( `- Delete file (${name})` )
    expect( await getStatus( path, ana )).toBe( 404 )
    const version = await getVersion()
    const changes = await getChanges( version )
    expect( changes.map( change => change.id )).toContain( name )
    expect( await restore( version, changes )).toBe( 200 )
    expect([ await getStatus( path, ana ), await getStatus( path ) ]).toEqual([ 200, 404 ])
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[`site/public${path}`] ).toBeDefined()
    expect( await getStatus( path )).toBe( 200 )
  })
  it( 'stays when the change that replaced it is undone first', async () => {
    const [ path, other ] = [ await upload( '#a1b2c3' ), await upload( '#c3b2a1' ) ]
    await save( 'home', 'hero.photo', path )
    await publish()
    await save( 'home', 'hero.photo', other )
    await remove( path )
    const [ , photo ] = await getDrafts()
    expect(( await send( 'DELETE', 'draft', photo! )).status ).toBe( 200 )
    expect( await getDrafts()).toEqual([])
    expect( await findImage( path )).toMatchObject({ isDraft: false, canDelete: false })
  })
  it( 'is gone from the gallery while a build still has it, and can be the only change', async () => {
    const path = `/images/${BUILT}`
    github.push({ [`site/public${path}`]: `base64:${Buffer.from( BUILT ).toString( 'base64' )}` })
    expect( await findImage( `/images/${FIXED}` )).toMatchObject({ canDelete: false })
    expect( await remove( `/images/${FIXED}` )).toBe( 409 )
    expect( await findImage( path )).toMatchObject({ canDelete: true })
    // Nobody can choose it any more, until the deletion is undone
    expect( await remove( path )).toBe( 200 )
    const choose = () => send( 'PATCH', 'field', { id: 'home/home.yml', field: 'hero.photo', value: path, previous: null, collection: 'home' })
    expect(( await choose()).status ).toBe( 422 )
    expect(( await send( 'DELETE', 'draft', { id: BUILT, field: '$image', collection: '$images' })).status ).toBe( 200 )
    expect( await findImage( path )).toMatchObject({ canDelete: true })
    await remove( path )
    expect( await publish()).toMatchObject({ status: 200, body: { published: 1 } })
    expect( github.getFiles()[`site/public${path}`] ).toBeUndefined()
    expect( await findImage( path )).toBeUndefined()
    const version = await getVersion()
    const changes = await getChanges( version )
    expect( changes ).toEqual([{ id: BUILT, base: null, field: '$image', value: { path, action: 'delete' }, collection: '$images' }])
    expect( await restore( version, changes )).toBe( 200 )
    expect( await findImage( path )).toMatchObject({ isDraft: true, canDelete: true })
    expect( await getDrafts()).toEqual([])
    expect(( await choose()).status ).toBe( 200 )
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[`site/public${path}`] ).toBeDefined()
    expect( await findImage( path )).toMatchObject({ isDraft: false })
  })
})

describe( 'text a developer restored in Git', () => {
  // The site was built from the original files, so it stands for a build after the text was restored
  const deploy = async ( commit: string ) => {
    await server.stop()
    server = await startSite( site.folder, 'production', { ...googleSettings, ...github.settings, NUXT_ALCHEMY_GITHUB_FOLDER: 'site', NUXT_ALCHEMY_DATABASE: database, NUXT_ALCHEMY_COMMIT: commit })
  }
  const waitForTitle = ( title: string ) => vi.waitFor( async () => {
    for ( const path of [ '/', '/cached' ])
      expect( await getText( path )).toContain( `<h1>${title}</h1>` )
  }, { timeout: 5_000, interval: 50 })
  it( 'shows after a deploy, and not before', async () => {
    const before = github.getHead().sha
    await save( 'home', 'hero.title', 'Published' )
    await publish()
    const published = github.getHead().sha
    github.push({ 'site/content/home.yml': original['site/content/home.yml']! })
    // An older build, one that is unknown, and one that doesn't say
    for ( const commit of [ before, 'f'.repeat( 40 ), '' ]) {
      await deploy( commit )
      await new Promise( done => setTimeout( done, 200 ))
      await waitForTitle( 'Published' )
      expect( countPublished()).toBe( 1 )
    }
    expect( github.getHead().parents ).toEqual([ published ])
    await deploy( github.getHead().sha )
    await waitForTitle( TITLE )
    expect( countPublished()).toBe( 0 )
  })
  it( 'keeps what was published after that build', async () => {
    await save( 'home', 'hero.title', 'First' )
    await publish()
    github.push({ 'site/content/home.yml': original['site/content/home.yml']! })
    const restored = github.getHead().sha
    await save( 'site', 'seats', 4 )
    await publish()
    await deploy( restored )
    await waitForTitle( TITLE )
    expect( await getText( '/' )).toContain( '4 seats left' )
    expect( countPublished()).toBe( 1 )
  })
  it( 'keeps the site as it was while GitHub is down', async () => {
    await save( 'home', 'hero.title', 'Published' )
    await publish()
    github.push({ 'site/content/home.yml': original['site/content/home.yml']! })
    github.failWhen(() => ({ status: 503 }))
    await deploy( github.getHead().sha )
    await waitForTitle( 'Published' )
    expect( countPublished()).toBe( 1 )
  })
})

describe( 'someone else\'s changes', () => {
  it( 'stay when they are about another field', async () => {
    await save( 'home', 'hero.title', 'Mine' )
    github.push({ 'site/content/home.yml': original['site/content/home.yml']!.replace( 'Come by', 'Visit us' ) })
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()['site/content/home.yml'] ).toBe( original['site/content/home.yml']!.replace( 'Come by', 'Visit us' ).replace( TITLE, 'Mine' ))
  })
  it.each([[ 'mine', 'Mine' ], [ 'theirs', 'Theirs' ]] as const )( 'to the same field need a decision: %s', async ( choice, expected ) => {
    await save( 'home', 'hero.title', 'Mine' )
    await save( 'site', 'seats', 3 )
    github.push({ 'site/content/home.yml': original['site/content/home.yml']!.replace( TITLE, 'Theirs' ) })
    const { status, body } = await publish()
    expect( status ).toBe( 409 )
    expect( body.data.issues ).toMatchObject([{ field: 'hero.title', theirs: 'Theirs' }])
    // Nothing was published, not even the change without a problem
    expect( github.getFiles()['site/content/site.yml'] ).toBe( original['site/content/site.yml'] )
    expect( await getDrafts()).toHaveLength( 2 )
    // A decision about an older version doesn't count
    expect( await publish({ choice, theirs: 'Older' })).toMatchObject({ status: 409 })
    const drafts = ( await getDrafts()).map(({ id, field, updatedAt, collection }) => ({ id, field, updatedAt, collection, ...field === 'hero.title' && { choice, theirs: 'Theirs' } }))
    expect(( await send( 'POST', 'publish', { drafts, message: MESSAGE })).status ).toBe( 200 )
    expect( github.getFiles()['site/content/home.yml'] ).toContain( `title: ${expected}\n` )
    expect( await getText( '/' )).toContain( `<h1>${expected}</h1>` )
  })
  it( 'made at the same moment are never lost', async () => {
    await save( 'home', 'hero.title', 'Mine' )
    github.pushDuring({ 'site/content/site.yml': 'seats: 9\n' })
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()['site/content/site.yml'] ).toBe( 'seats: 9\n' )
    expect( github.getFiles()['site/content/home.yml'] ).toContain( 'title: Mine' )
  })
  it( 'to a draft are noticed before it is published', async () => {
    await save( 'home', 'hero.title', 'Seen' )
    const [ seen ] = await getDrafts()
    await new Promise( done => setTimeout( done, 5 ))
    await save( 'home', 'hero.title', 'Not seen', boris )
    expect( await publish({ updatedAt: seen!.updatedAt })).toMatchObject({ status: 409 })
    expect( github.getFiles()).toEqual( original )
  })
})

describe( 'when something goes wrong', () => {
  it.each([
    [ 'GitHub is down', { status: 503 }, 502 ],
    [ 'there were too many requests', { status: 403, headers: { 'retry-after': '60' } }, 502 ],
    [ 'the app lost its access', { status: 403 }, 500 ]
  ])( 'keeps the drafts and changes nothing: %s', async ( _, failure, status ) => {
    await save( 'home', 'hero.title', 'Mine' )
    github.failWhen(({ path }) => path.endsWith( '/git/trees' ) ? failure : undefined )
    const result = await publish()
    expect( result.status ).toBe( status )
    expect( JSON.stringify( result.body )).not.toMatch( /Broken|acme|ghs_/ )
    expect( await getText( '/' )).toContain( TITLE )
    expect( await getDrafts()).toHaveLength( 1 )
    github.failWhen()
    expect( await publish()).toMatchObject({ status: 200 })
  })
  it( 'does not publish twice when the answer got lost', async () => {
    await save( 'home', 'hero.title', 'Mine' )
    github.failWhen(({ method }) => method === 'PATCH' ? { status: 0, isApplied: true } : undefined )
    expect( await publish()).toMatchObject({ status: 502 })
    const { sha } = github.getHead()
    github.failWhen()
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getHead().sha ).toBe( sha )
    expect( await getText( '/' )).toContain( '<h1>Mine</h1>' )
  })
  it( 'gets a new token when the old one was withdrawn', async () => {
    await save( 'home', 'hero.title', 'One' )
    await publish()
    github.revokeTokens()
    await save( 'home', 'hero.title', 'Two' )
    expect( await publish()).toMatchObject({ status: 200 })
  })
  it( 'refuses a draft that breaks a rule of the schema', async () => {
    await save( 'home', 'hero.title', 'Mine' )
    runInDatabase( 'UPDATE drafts SET value = ?', JSON.stringify( 'x'.repeat( 99 )))
    expect( await publish()).toMatchObject({ status: 422, body: { data: { issues: [{ field: 'hero.title', message: 'Too long. Use at most 60 characters.' }] } } })
    expect( github.getFiles()).toEqual( original )
  })
})

describe( 'access', () => {
  it( 'is for editors on this site only', async () => {
    await save( 'home', 'hero.title', 'Mine' )
    expect(( await publish({}, '' )).status ).toBe( 401 )
    expect(( await send( 'POST', 'publish', { drafts: await getDrafts(), message: MESSAGE }, ana, 'https://evil.example' )).status ).toBe( 403 )
    for ( const drafts of [ undefined, [], [ null ], [{ id: 'home/home.yml', field: 'hero.title', collection: 'home' }] ])
      expect(( await send( 'POST', 'publish', { drafts, message: MESSAGE })).status ).toBe( 400 )
    const [ draft ] = await getDrafts()
    for ( const message of [ undefined, 3, ' \n ', 'a'.repeat( 121 ) ]) {
      const response = await send( 'POST', 'publish', { drafts: [ draft ], message })
      expect( response.status ).toBe( 400 )
      expect(( await response.json()).message ).toContain( 'Say what you changed' )
    }
    expect(( await send( 'POST', 'publish', { drafts: [ draft, draft ], message: MESSAGE })).status ).toBe( 400 )
    expect( github.calls ).toEqual([])
  })
  it( 'keeps the key and the token on the server', async () => {
    await save( 'home', 'hero.title', 'Mine' )
    await publish()
    const names = ( await readdir( `${site.folder}/.data` )).filter( name => name.includes( '.sqlite' ))
    expect( names.length ).toBeGreaterThan( 0 )
    for ( const name of names )
      expect(( await readFile( `${site.folder}/.data/${name}` )).toString( 'latin1' )).not.toMatch( /ghs_\d|PRIVATE KEY/ )
    for ( const path of [ '/', '/api/_alchemy/fields', '/api/_alchemy/session', '/api/_alchemy/drafts' ])
      expect( await getText( path, ana )).not.toMatch( /ghs_\d|PRIVATE KEY|acme/ )
  })
  it( 'is off until it is set up', async () => {
    const other  = await startSite( site.folder, 'production', googleSettings )
    const cookie = ( await signIn( other.url, 'ana@example.com' )).cookie
    const fields = await ( await fetch( `${other.url}/api/_alchemy/fields`, { headers: { cookie } })).json()
    const result = await fetch( `${other.url}/api/_alchemy/publish`, { method: 'POST', body: JSON.stringify({ drafts: [{ id: 'a', field: 'b', updatedAt: 1, collection: 'home' }], message: MESSAGE }), headers: { cookie, origin: other.url, 'content-type': 'application/json' } })
    await other.stop()
    expect( fields.canPublish ).toBe( false )
    expect( result.status ).toBe( 400 )
  })
})

describe( 'the history', () => {
  type Entry  = { name: string, isOwn: boolean, summary: string, version: string }
  type Change = { id: string, field: string, base: unknown, value: unknown, state?: string, collection: string }

  const read       = async ( path: string, cookie = ana ) => await ( await fetch( `${server.url}/api/_alchemy/${path}`, { headers: { cookie } })).json()
  const getEntries = async ( cookie = ana ) => ( await read( 'history', cookie )).entries as Entry[]
  const getChanges = async ( version: string ) => await read( `changes?version=${version}` ) as Change[]
  const restore    = async ( version: string, changes: object[], isConfirmed = false, cookie = ana ) => {
    const response = await send( 'POST', 'restore', { version, changes, isConfirmed }, cookie )
    return { status: response.status, body: await response.json() }
  }

  it( 'lists what editors published, without code changes and email addresses', async () => {
    await save( 'home', 'hero.title', 'Fresh bread', boris )
    await publish({}, boris )
    github.push({ 'site/content/site.yml': original['site/content/site.yml']!.replace( 'seats: 12', 'seats: 7' ) })
    github.push({ 'site/readme.md': 'Not content' })
    const entries = await getEntries()
    expect( entries.map(({ name, isOwn, summary }) => [ name, isOwn, summary ])).toEqual([
      [ 'boris', false, MESSAGE ]
    ])
    expect(( await getEntries( boris ))[0] ).toMatchObject({ isOwn: true })
    expect( JSON.stringify( await read( 'history' ))).not.toContain( '@' )
    expect( await getChanges( entries[0]!.version )).toEqual([{ id: 'home/home.yml', field: 'hero.title', collection: 'home', base: TITLE, value: 'Fresh bread' }])
  })
  it( 'undoes one change as a draft, which goes on the site like any other', async () => {
    await save( 'home', 'hero.title', 'Fresh bread' )
    await save( 'site', 'seats', 3 )
    await publish()
    const [ entry ] = await getEntries()
    const changes   = await getChanges( entry!.version )
    expect( changes.map( change => change.field )).toEqual([ 'hero.title', 'seats' ])
    expect( await restore( entry!.version, [ changes[0]! ], false, boris )).toEqual({ status: 200, body: { restored: 1 } })
    expect( await getText( '/' )).toContain( 'Fresh bread' )
    expect( await getDrafts()).toMatchObject([{ field: 'hero.title', value: TITLE, base: 'Fresh bread', editorName: 'boris' }])
    expect(( await getChanges( entry!.version )).map( change => change.state )).toEqual([ 'undone', undefined ])
    expect( await publish()).toMatchObject({ status: 200 })
    expect( await getText( '/' )).toContain( TITLE )
    expect( github.getFiles()['site/content/home.yml'] ).toBe( original['site/content/home.yml'] )
  })
  it( 'asks before something newer gets lost, drafts included', async () => {
    await save( 'site', 'seats', 3 )
    await publish()
    const [ entry ] = await getEntries()
    await save( 'site', 'seats', 5, boris )
    const changes = await getChanges( entry!.version )
    expect( changes ).toMatchObject([{ state: 'changed' }])
    expect( await restore( entry!.version, changes )).toMatchObject({ status: 409 })
    expect( await getDrafts()).toMatchObject([{ value: 5 }])
    expect( await restore( entry!.version, changes, true )).toMatchObject({ status: 200 })
    expect( await getDrafts()).toMatchObject([{ value: 12 }])
  })
  it( 'takes only its own part out of a text', async () => {
    const story = original['site/content/story.md']!
    github.push({ 'site/content/story.md': story.replace( 'Come by any morning.', 'Come by at night.' ) })
    // The build doesn't have it, so what editors see is as before
    expect( await getChanges( github.getHead().sha )).toMatchObject([{ field: 'body', base: 'Come by any morning.', value: 'Come by at night.', state: 'undone' }])
  })
  it( 'refuses visitors, unknown versions and other branches', async () => {
    const version = github.getHead().sha
    for ( const path of [ 'history', `changes?version=${version}` ])
      expect(( await fetch( `${server.url}/api/_alchemy/${path}` )).status ).toBe( 401 )
    expect(( await send( 'POST', 'restore', { version, changes: [{ id: 'site/site.yml', field: 'seats', collection: 'site' }] }, '' )).status ).toBe( 401 )
    expect( await restore( '../../../user', [{ id: 'a', field: 'b', collection: 'c' }])).toMatchObject({ status: 400 })
    expect( await restore( 'a'.repeat( 40 ), [{ id: 'a', field: 'b', collection: 'c' }])).toMatchObject({ status: 404 })
    expect( await restore( version, [])).toMatchObject({ status: 400 })
  })
  it( 'says so when GitHub doesn\'t answer, and works again later', async () => {
    github.failWhen(() => ({ status: 500 }))
    const failed = await fetch( `${server.url}/api/_alchemy/history`, { headers: { cookie: ana } })
    expect( failed.status ).toBe( 502 )
    expect(( await failed.json()).message ).toContain( 'The history didn\'t load' )
    github.failWhen()
    expect( await getEntries()).toEqual([])
  })
})
