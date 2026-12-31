import { existsSync } from 'node:fs'
import { startGitHub } from './fake-github'
import { createPicture } from '../images'
import { googleSettings, signIn } from './browser'
import { buildSite, startSite, createSite, readContent } from './site'
import { it, expect, afterAll, describe, afterEach, beforeAll, beforeEach } from 'vitest'

import type { Draft } from '../../src/runtime/types'

const TITLE  = 'Bread worth getting up for'
const HEADER = 'x-alchemy-unsent'

let site: Awaited<ReturnType<typeof createSite>>
let github: Awaited<ReturnType<typeof startGitHub>>
let servers: Awaited<ReturnType<typeof startSite>>[] = []
let original: Record<string, string>

/** Keeps unsent changes like the editor's browser does. */

function createBrowser( url: string, cookie: string ) {
  const browser = {
    unsent: '0.',
    async request( method: string, path: string, body?: object | Uint8Array ) {
      const response = await fetch( url + path, { method, body: body instanceof Uint8Array ? body as BodyInit : body && JSON.stringify( body ), headers: { cookie, origin: url, [HEADER]: browser.unsent, ...body && !( body instanceof Uint8Array ) && { 'content-type': 'application/json' } } })
      browser.unsent = method === 'GET' ? browser.unsent : response.headers.get( HEADER ) ?? browser.unsent
      return response
    },
    save:   ( value: unknown, previous: unknown = TITLE, field = 'hero.title' ) => browser.request( 'PATCH', '/api/_alchemy/field', { id: 'home/home.yml', collection: 'home', field, value, previous }),
    send:   async ( choices?: object[] ) => await ( await browser.request( 'POST', '/api/_alchemy/send', { choices })).json() as { issues: { theirs: unknown }[] },
    drafts: async () => await ( await browser.request( 'GET', '/api/_alchemy/drafts' )).json() as Draft[],
    page:   async () => ( await browser.request( 'GET', '/' )).text(),
    publish: async () => browser.request( 'POST', '/api/_alchemy/publish', { message: 'New', drafts: ( await browser.drafts()).map(({ id, field, updatedAt, collection }) => ({ id, field, updatedAt, collection })) })
  }
  return browser
}

// Without the setting, as this is what a site does by itself

function start( settings: Record<string, string> = {}) {
  return startSite( site.folder, 'production', { ...googleSettings, ...github.settings, NUXT_ALCHEMY_GITHUB_FOLDER: 'site', NUXT_ALCHEMY_DRAFTS: undefined, ...settings }).then( server => { servers.push( server ); return server })
}

async function open( email: string, server = servers[0]! ) {
  return createBrowser( server.url, ( await signIn( server.url, email )).cookie )
}

const countWrites = () => github.calls.filter( call => call.method !== 'GET' && call.path.includes( '/git/' )).length

beforeAll( async () => {
  site     = await createSite( 'github-drafts' )
  original = await readContent( site.folder )
  await buildSite( site.folder )
})

beforeEach( async () => {
  github  = await startGitHub( original )
  servers = []
  await start()
})

afterEach( async () => {
  await Promise.all( servers.map( server => server.stop()))
  await github.stop()
})

afterAll(() => site?.remove())

describe( 'drafts on GitHub', () => {
  it( 'need a GitHub App before anyone can sign in', async () => {
    const server = await startSite( site.folder, 'production', { ...googleSettings, NUXT_ALCHEMY_DRAFTS: undefined })
    servers.push( server )
    expect( await ( await fetch( server.url )).text()).toContain( TITLE )
    const page = await ( await fetch( `${server.url}/alchemy` )).text()
    expect( page ).toContain( 'set up for this site yet' )
    expect( page ).not.toContain( 'Sign in with Google' )
    const login = await fetch( `${server.url}/api/_alchemy/google/login`, { redirect: 'manual' })
    expect( login.headers.get( 'location' )).toBe( '/alchemy?problem=setup' )
  })

  it( 'wait in the browser, and are shown there right away', async () => {
    const [ ana, boris ] = [ await open( 'ana@example.com' ), await open( 'boris@example.com' ) ]
    const count = countWrites()
    expect(( await ana.save( 'Waiting' )).status ).toBe( 200 )
    expect( ana.unsent ).toMatch( /^1\.[\w-]+$/ )
    expect( countWrites()).toBe( count )
    expect( await ana.page()).toContain( '<h1>Waiting</h1>' )
    expect( await ana.drafts()).toMatchObject([{ value: 'Waiting', isOwn: true }])
    expect( await boris.drafts()).toEqual([])
    expect( await ana.send()).toEqual({ issues: [] })
    expect( ana.unsent ).toBe( '0.' )
    expect( countWrites()).toBe( count + 3 )
    // Someone else's changes can't be used
    await new Promise( done => setTimeout( done, 3100 ))
    expect( await boris.drafts()).toMatchObject([{ value: 'Waiting', isOwn: false }])
    await ana.save( 'More', 'Waiting' )
    boris.unsent = ana.unsent
    expect( await boris.drafts()).toMatchObject([{ value: 'Waiting' }])
  })

  it( 'say nothing to others, and need no database', async () => {
    const ana = await open( 'ana@example.com' )
    await ana.save( 'Secret plan' )
    await ana.send()
    const all = [ ...github.refs.keys() ].map( name => `${name} ${JSON.stringify( github.readRef( name ))}` ).join()
    expect( github.refs.size ).toBeGreaterThan( 0 )
    expect( all ).not.toMatch( /secret|ana@|example|home|hero/i )
    expect( Object.keys( github.getFiles())).toEqual( Object.keys( original ))
    expect( await ( await fetch( servers[0]!.url )).text()).toContain( TITLE )
    expect( existsSync( `${site.folder}/.data/alchemy.sqlite` )).toBe( false )
  })

  it( 'ask when two editors changed the same', async () => {
    const [ ana, boris ] = [ await open( 'ana@example.com' ), await open( 'boris@example.com' ) ]
    await Promise.all([ ana.save( 'Ana' ), boris.save( 'Boris' ) ])
    await ana.send()
    const { issues } = await boris.send()
    expect( issues ).toMatchObject([{ field: 'hero.title', theirs: 'Ana' }])
    expect( boris.unsent ).toMatch( /^1\./ )
    expect(( await boris.publish()).status ).toBe( 409 )
    expect( await boris.send([{ ...issues[0], choice: 'mine' }])).toEqual({ issues: [] })
    expect( await boris.drafts()).toMatchObject([{ value: 'Boris' }])
  })

  it( 'are sent by two editors at the same time', async () => {
    const [ ana, boris ] = [ await open( 'ana@example.com' ), await open( 'boris@example.com' ) ]
    await Promise.all([ ana.save( 'Ana' ), boris.save( 'Visit', 'Come by', 'visit.title' ) ])
    const count = github.calls.length
    github.setDelay( 150 )
    expect( await Promise.all([ ana.send(), boris.send() ])).toEqual([{ issues: [] }, { issues: [] }])
    github.setDelay( 0 )
    // Both began before either was done
    const writes = github.calls.slice( count ).filter( call => call.method !== 'GET' ).map( call => call.path.split( '/git/' )[1]!.split( '/' )[0] )
    expect( writes ).toEqual([ 'trees', 'trees', 'commits', 'commits', 'refs', 'refs' ])
    expect(( await ana.drafts()).map( draft => draft.value ).sort()).toEqual([ 'Ana', 'Visit' ])
    expect(( await boris.drafts()).map( draft => draft.value ).sort()).toEqual([ 'Ana', 'Visit' ])
  })

  it( 'ask when two editors send the same field at the same time', async () => {
    const [ ana, boris ] = [ await open( 'ana@example.com' ), await open( 'boris@example.com' ) ]
    await Promise.all([ ana.save( 'Ana' ), boris.save( 'Boris' ) ])
    github.setDelay( 50 )
    const answers = await Promise.all([ ana.send(), boris.send() ])
    github.setDelay( 0 )
    expect( answers.flatMap( answer => answer.issues )).toHaveLength( 1 )
    expect([ ana.unsent, boris.unsent ].filter( unsent => unsent === '0.' )).toHaveLength( 1 )
  })

  it( 'are published without asking GitHub for more than needed', async () => {
    const ana   = await open( 'ana@example.com' )
    const image = new Uint8Array( await createPicture( '#c3b2a1', 640, 480 ).png().toBuffer())
    const { path } = await ( await ana.request( 'POST', '/api/_alchemy/image', image )).json() as { path: string }
    await ana.save( path, null, 'hero.photo' )
    await ana.save( 'Quick' )
    await ana.send()
    const drafts = ( await ana.drafts()).map(({ id, field, updatedAt, collection }) => ({ id, field, updatedAt, collection }))
    const count  = github.calls.length
    expect(( await ana.request( 'POST', '/api/_alchemy/publish', { drafts, message: 'New' })).status ).toBe( 200 )
    const calls = github.calls.slice( count ).map( call => `${call.method} ${call.path.replace( '/repos/acme/bakery/', '' ).replace( /alchemy\/\w+$/, 'alchemy/…' )}` )
    expect( calls.sort()).toEqual([
      'GET branches/main',
      'GET contents/site/content/home.yml',
      'GET git/matching-refs/alchemy/',
      'PATCH git/refs/alchemy/…',
      'PATCH git/refs/heads/main',
      'POST git/blobs',
      'POST git/commits',
      'POST git/commits',
      'POST git/trees',
      'POST git/trees'
    ])
  })

  it( 'keep what someone else wrote while the same was published', async () => {
    const [ ana, boris ] = [ await open( 'ana@example.com' ), await open( 'boris@example.com' ) ]
    await ana.save( 'Ana' )
    await ana.send()
    await new Promise( done => setTimeout( done, 3100 ))
    const [ draft ] = await boris.drafts()
    await boris.save( 'Boris', 'Ana' )
    github.setDelay( 100 )
    const { id, field, updatedAt, collection } = draft!
    const [ published ] = await Promise.all([ ana.request( 'POST', '/api/_alchemy/publish', { message: 'New', drafts: [{ id, field, updatedAt, collection }] }), new Promise( done => setTimeout( done, 350 )).then(() => boris.send()) ])
    github.setDelay( 0 )
    expect( published.status ).toBe( 200 )
    expect( github.getFiles()['site/content/home.yml'] ).toContain( 'title: Ana' )
    expect( await boris.drafts()).toMatchObject([{ value: 'Boris' }])
  })

  it( 'are published for every server, with their pictures', async () => {
    const other = await start()
    const ana   = await open( 'ana@example.com' )
    const image = new Uint8Array( await createPicture( '#a1b2c3', 640, 480 ).png().toBuffer())
    const { path } = await ( await ana.request( 'POST', '/api/_alchemy/image', image )).json() as { path: string }
    expect( ana.unsent ).toBe( '0.' )
    await ana.save( path, null, 'hero.photo' )
    await ana.save( 'Published' )
    // A session works everywhere, and a draft's picture is for editors
    expect(( await fetch( other.url + path )).status ).toBe( 404 )
    expect(( await createBrowser( other.url, ( await signIn( other.url, 'ana@example.com' )).cookie ).request( 'GET', path )).status ).toBe( 200 )
    expect(( await ana.publish()).status ).toBe( 200 )
    expect( github.getFiles()['site/content/home.yml'] ).toContain( 'title: Published' )
    expect( github.getFiles()[`site/public${path}`] ).toMatch( /^base64:/ )
    expect( await ana.drafts()).toEqual([])
    const third = await start()
    expect( await ( await fetch( third.url )).text()).toContain( '<h1>Published</h1>' )
    expect(( await fetch( third.url + path )).headers.get( 'cache-control' )).toContain( 'immutable' )
    // A build of that commit knows what it has, without another request
    const count = github.calls.length
    const built = await start({ NUXT_ALCHEMY_COMMIT: github.getHead().sha })
    expect( await ( await fetch( built.url )).text()).toContain( TITLE )
    expect( github.calls.slice( count ).filter( call => call.path.includes( '/compare/' ))).toEqual([])
  })

  it( 'stay in the browser while GitHub is down, and nothing looks saved that isn\'t', async () => {
    const ana = await open( 'ana@example.com' )
    await ana.save( 'Waiting' )
    const { unsent } = ana
    github.failWhen(() => ({ status: 503 }))
    expect(( await ana.request( 'POST', '/api/_alchemy/send', {})).status ).toBe( 502 )
    expect( ana.unsent ).toBe( unsent )
    expect(( await fetch( servers[0]!.url )).status ).toBe( 200 )
    github.failWhen()
    // The answer gets lost, and the same is sent again
    github.failWhen( call => call.path.endsWith( '/git/refs' ) || call.path.includes( '/git/refs/' ) ? { status: 200, isApplied: true } : undefined )
    expect(( await ana.request( 'POST', '/api/_alchemy/send', {})).status ).toBe( 502 )
    github.failWhen()
    expect( await ana.send()).toEqual({ issues: [] })
    expect( await ana.drafts()).toMatchObject([{ value: 'Waiting' }])
  })
})
