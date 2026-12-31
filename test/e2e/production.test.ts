import { signIn, gitHubSettings, googleSettings, signInWithGitHub } from './browser'
import { createPhoto, createPicture } from '../images'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'
import { buildSite, startSite, createSite, addLanguages } from './site'
import { cp, stat, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'

import type { TodoPage, FoundPage } from '../../src/runtime/types'

const TITLE = 'Bread worth getting up for'

let site: Awaited<ReturnType<typeof createSite>>
let server: Awaited<ReturnType<typeof startSite>>
let ana: string
let boris: string

function getText( path: string, cookie = '' ) {
  return fetch( server.url + path, { headers: { cookie } }).then( response => response.text())
}

function send( method: string, path: string, body: object, cookie = '', origin = server.url ) {
  return fetch( `${server.url}/api/_alchemy/${path}`, { method, body: JSON.stringify( body ), headers: { cookie, origin, 'content-type': 'application/json' } })
}

/** Uploads a picture like the editor does. */

async function upload( file: Buffer, cookie = ana, origin = server.url, query = '' ) {
  const response = await fetch( `${server.url}/api/_alchemy/image${query}`, { method: 'POST', body: new Uint8Array( file ), headers: { cookie, origin } })
  return { status: response.status, path: ( await response.json()).path as string }
}

function sendUndo( key: string ) {
  return send( 'POST', 'undo', { key }, ana )
}

function save( value: string, previous: string, cookie = '', field = 'hero.title', origin = server.url ) {
  return send( 'PATCH', 'field', { id: 'home/home.yml', collection: 'home', field, value, previous }, cookie, origin )
}

beforeAll( async () => {
  site = await createSite( 'production' )
  const pages = `${site.folder}/app/pages`
  await cp( `${pages}/index.vue`, `${pages}/cached.vue` )
  await cp( `${pages}/index.vue`, `${pages}/static.vue` )
  await mkdir( `${site.folder}/server/api`, { recursive: true })
  await writeFile( `${site.folder}/server/api/rule.get.ts`, 'export default defineEventHandler( event => getEditableDocument( event, \'home\' ))' )
  // Outside of the cache rule below, which takes the cookies away
  await mkdir( `${site.folder}/server/routes`, { recursive: true })
  await cp( `${site.folder}/server/api/order.get.ts`, `${site.folder}/server/routes/order-final.get.ts` )
  await writeFile( `${site.folder}/server/routes/order-draft.get.ts`, 'export default defineEventHandler( event => getAlchemySettings( event, \'site\', { withDrafts: true }))' )
  await writeFile( `${site.folder}/server/api/varies.get.ts`, 'export default defineCachedEventHandler( event => getEditableDocument( event, \'home\' ), { maxAge: 60, varies: [ \'cookie\' ], getKey: () => \'same-for-all\' })' )
  await addLanguages( site.folder )
  const config = await readFile( `${site.folder}/nuxt.config.ts`, 'utf8' )
  await writeFile( `${site.folder}/nuxt.config.ts`, config.replace( 'defineNuxtConfig({', `defineNuxtConfig({
    routeRules: { '/cached': { swr: 60 }, '/api/**': { swr: 60 }, '/static': { prerender: true }, '/': { headers: { 'cache-control': 'public, max-age=600', 'cdn-cache-control': 'max-age=600' } } },` ))
  await buildSite( site.folder )
  server = await startSite( site.folder, 'production', googleSettings )
  ana    = ( await signIn( server.url, 'ana@example.com' )).cookie
  boris  = ( await signIn( server.url, 'boris@example.com' )).cookie
})

afterAll( async () => {
  await server?.stop()
  await site?.remove()
})

describe( 'visitors', () => {
  it( 'get plain tags and no reference to the editor', async () => {
    const files  = await readdir( `${site.folder}/.output/public/_nuxt`, { recursive: true })
    const editor = []
    for ( const file of files.filter( name => /\.(js|css)$/.test( name ))) {
      if ( /contenteditable|alchemy-(ui|bar|spot|text|popover|form|value|list|item|control|new|untranslated)|_alchemy\/(field|list|draft)/.test( await readFile( `${site.folder}/.output/public/_nuxt/${file}`, 'utf8' )))
        editor.push( file )
    }
    expect( editor.length ).toBeGreaterThan( 0 )
    for ( const path of [ '/', '/cached', '/static' ]) {
      const html = await getText( path )
      expect( html ).toContain( `<h1>${TITLE}</h1>` )
      expect( html ).not.toMatch( /contenteditable|alchemy-(ui|bar|spot|text|item|list|editor|handle|untranslated)|\$alchemy/ )
      for ( const file of editor )
        expect( html ).not.toContain( file )
      // Small helpers that the site's own pages share may be fetched in advance, but nothing of the editor
      for ( const [ , file ] of html.matchAll( /rel="prefetch"[^>]*href="\/_nuxt\/([^"]+)"/g ))
        expect( await readFile( `${site.folder}/.output/public/_nuxt/${file}`, 'utf8' )).not.toMatch( /alchemy|Editor|contenteditable/ )
    }
  })
  it( 'cannot write, list drafts or use the development login', async () => {
    expect(( await save( 'x', TITLE )).status ).toBe( 401 )
    expect(( await save( 'x', TITLE, 'alchemy-session=guess; alchemy-editor=1' )).status ).toBe( 401 )
    expect(( await send( 'DELETE', 'draft', {})).status ).toBe( 401 )
    expect(( await fetch( `${server.url}/api/_alchemy/drafts` )).status ).toBe( 401 )
    expect(( await fetch( `${server.url}/api/_alchemy/fields` )).status ).toBe( 401 )
    const local = await send( 'POST', 'local-login', {})
    expect( local.ok ).toBe( false )
    expect( local.headers.getSetCookie()).toEqual([])
  })
  it( 'only reach collections made editable', async () => {
    expect(( await fetch( `${server.url}/api/_alchemy/document?collection=info` )).status ).toBe( 404 )
  })
})

describe( 'sign-in', () => {
  it( 'protects the session cookie and stores only its hash', async () => {
    const { google, setCookies } = await signIn( server.url, 'ana@example.com' )
    const session = setCookies.find( cookie => cookie.startsWith( 'alchemy-session=' ))!
    expect( session ).toMatch( /HttpOnly/i )
    expect( session ).toMatch( /SameSite=Lax/i )
    expect( google.origin ).toBe( 'https://accounts.google.com' )
    expect( google.searchParams.get( 'redirect_uri' )).toBe( `${server.url}/api/_alchemy/google/callback` )
    const token = session.slice( 'alchemy-session='.length ).split( ';' )[0]!
    const files = ( await readdir( `${site.folder}/.data` )).filter( name => name.startsWith( 'alchemy.sqlite' ))
    expect( files ).toContain( 'alchemy.sqlite' )
    for ( const file of files ) {
      expect(( await readFile( `${site.folder}/.data/${file}` )).includes( token )).toBe( false )
      expect(( await stat( `${site.folder}/.data/${file}` )).mode & 0o077 ).toBe( 0 )
    }
  })
  it( 'shows a picture only from Google itself', async () => {
    const getEditor = async ( picture?: string ) => {
      const { cookie } = await signIn( server.url, 'boris@example.com', { claims: { picture } })
      return JSON.parse( await getText( '/api/_alchemy/session', cookie )).editor
    }
    const boris   = { name: 'boris', email: 'boris@example.com' }
    const picture = 'https://lh3.googleusercontent.com/a/x=s96-c'
    expect( await getEditor( picture )).toEqual({ ...boris, picture })
    for ( const other of [ undefined, 'http://lh3.googleusercontent.com/a', 'https://evil.example/a', 'https://googleusercontent.com.evil.example/a', 'javascript:alert(1)' ])
      expect( await getEditor( other )).toEqual( boris )
  })
  it.each([
    [ 'someone who is not invited', 'eve@example.com', {}, 'not-invited' ],
    [ 'an unverified address', 'ana@example.com', { claims: { email_verified: false } }, 'failed' ],
    [ 'a token for another app', 'ana@example.com', { claims: { aud: 'other' } }, 'failed' ],
    [ 'a token from another login', 'ana@example.com', { claims: { nonce: 'other' } }, 'failed' ],
    [ 'an expired token', 'ana@example.com', { claims: { exp: 1 } }, 'failed' ],
    [ 'an invited address on another Google account', 'ana@example.com', { claims: { sub: 'new-owner' } }, 'not-invited' ],
    [ 'an answer to a login this browser never started', 'ana@example.com', { state: 'forged' }, 'expired' ]
  ])( 'refuses %s', async ( _, email, options, problem ) => {
    const { cookie, location } = await signIn( server.url, email, options )
    expect( location ).toBe( `/alchemy?problem=${problem}` )
    expect( cookie ).toBe( '' )
    expect( await getText( location!, '' )).toContain( 'role="alert"' )
  })
  it( 'returns to a page of this site only', async () => {
    expect(( await signIn( server.url, 'ana@example.com', { to: '/cached?a=1' })).location ).toBe( '/cached?a=1' )
    for ( const to of [ 'https://evil.example', '//evil.example', '/\\evil.example', '/\t/evil.example', 'javascript:alert(1)' ])
      expect(( await signIn( server.url, 'ana@example.com', { to })).location ).toBe( '/' )
  })
  it( 'ends for real when signing out', async () => {
    const { cookie } = await signIn( server.url, 'ana@example.com' )
    expect(( await fetch( `${server.url}/api/_alchemy/drafts`, { headers: { cookie } })).status ).toBe( 200 )
    expect(( await send( 'POST', 'logout', {}, cookie )).status ).toBe( 200 )
    expect(( await fetch( `${server.url}/api/_alchemy/drafts`, { headers: { cookie } })).status ).toBe( 401 )
  })
  it( 'ends at once when someone is taken off the list', async () => {
    const other = await startSite( site.folder, 'production', { ...googleSettings, NUXT_ALCHEMY_EDITORS: 'boris@example.com' })
    const statuses = await Promise.all([ ana, boris ].map( cookie => fetch( `${other.url}/api/_alchemy/drafts`, { headers: { cookie } }).then( response => response.status )))
    await other.stop()
    expect( statuses ).toEqual([ 401, 200 ])
  })
})

describe( 'sign-in with GitHub', () => {
  const verified = ( email: string, primary = true ) => ({ email, primary, verified: true })
  let other: Awaited<ReturnType<typeof startSite>>
  beforeAll( async () => {
    other = await startSite( site.folder, 'production', { ...googleSettings, ...gitHubSettings, NUXT_ALCHEMY_EDITORS: 'cara@example.com, dan@example.com, ana@example.com', NUXT_ALCHEMY_DATABASE: `${site.folder}/.data/github.sqlite` })
  })
  afterAll(() => other?.stop())
  it( 'is only there when the site is set up for it', async () => {
    expect( await getText( '/alchemy' )).not.toContain( 'GitHub' )
    expect(( await fetch( `${server.url}/api/_alchemy/github/login`, { redirect: 'manual' })).headers.get( 'location' )).toBe( '/alchemy?problem=setup' )
    const page = await ( await fetch( `${other.url}/alchemy?to=/cached` )).text()
    expect( page ).toContain( 'href="/api/_alchemy/github/login?to=%2Fcached">Sign in with GitHub' )
    expect( page ).toContain( 'Sign in with Google' )
  })
  it( 'finds the invited address among the verified ones', async () => {
    const { github, cookie, location } = await signInWithGitHub( other.url, { emails: [ verified( 'Cara@Example.com', false ), verified( 'private@example.com' ) ] }, { to: '/cached' })
    expect( github.origin + github.pathname ).toBe( 'https://github.com/login/oauth/authorize' )
    expect( github.searchParams.get( 'redirect_uri' )).toBe( `${other.url}/api/_alchemy/github/callback` )
    expect( location ).toBe( '/cached' )
    const { editor } = await ( await fetch( `${other.url}/api/_alchemy/session`, { headers: { cookie } })).json()
    expect( editor ).toEqual({ name: 'octocat', email: 'cara@example.com', picture: 'https://avatars.githubusercontent.com/u/7?v=4' })
  })
  it.each([
    [ 'someone who is not invited', { emails: [ verified( 'eve@example.com' ) ] }, {}, 'not-invited' ],
    [ 'an invited address that is not verified', { emails: [ verified( 'eve@example.com' ), { email: 'dan@example.com', primary: false, verified: false } ] }, {}, 'not-invited' ],
    [ 'an invited address that only the profile has', { user: { email: 'dan@example.com' }, emails: [ verified( 'eve@example.com' ) ] }, {}, 'not-invited' ],
    [ 'an app that may not see addresses', { user: { email: 'dan@example.com' } }, {}, 'failed' ],
    [ 'an invited address on another GitHub account', { user: { id: 8 }, emails: [ verified( 'cara@example.com' ) ] }, {}, 'not-invited' ],
    [ 'an answer to a login this browser never started', { emails: [ verified( 'dan@example.com' ) ] }, { state: 'forged' }, 'expired' ]
  ])( 'refuses %s', async ( _, person, options, problem ) => {
    const { cookie, location } = await signInWithGitHub( other.url, person, options )
    expect( location ).toBe( `/alchemy?problem=${problem}` )
    expect( cookie ).toBe( '' )
  })
  it( 'does not take an answer that was meant for the other provider', async () => {
    const start = await fetch( `${other.url}/api/_alchemy/google/login`, { redirect: 'manual' })
    const state = new URL( start.headers.get( 'location' )! ).searchParams.get( 'state' )
    const response = await fetch( `${other.url}/api/_alchemy/github/callback?code=x&state=${state}`, { redirect: 'manual', headers: { cookie: start.headers.getSetCookie()[0]!.split( ';' )[0]! } })
    expect( response.headers.get( 'location' )).toBe( '/alchemy?problem=expired' )
  })
  it( 'lets one person use both, and keeps each account tied to the address', async () => {
    const withGitHub = ( id: number ) => signInWithGitHub( other.url, { user: { id }, emails: [ verified( 'ana@example.com' ) ] })
    expect(( await signIn( other.url, 'ana@example.com' )).location ).toBe( '/' )
    expect(( await withGitHub( 1 )).location ).toBe( '/' )
    expect(( await withGitHub( 2 )).location ).toBe( '/alchemy?problem=not-invited' )
    expect(( await signIn( other.url, 'ana@example.com' )).location ).toBe( '/' )
    expect(( await signIn( other.url, 'ana@example.com', { claims: { sub: 'new-owner' } })).location ).toBe( '/alchemy?problem=not-invited' )
  })
})

describe( 'drafts', () => {
  it( 'show up for every editor and never for visitors, whoever comes first', async () => {
    expect( await ( await save( 'Secret draft', TITLE, ana )).json()).toEqual({ value: 'Secret draft', target: 'draft', revert: expect.any( String ) })
    // New addresses, so an editor's request is the one that fills each cache
    for ( const path of [ '/', '/cached?first=editor', '/api/rule?first=editor', '/api/varies' ]) {
      const forEditor  = await fetch( server.url + path, { headers: { cookie: ana } })
      const forVisitor = await getText( path )
      await forEditor.text()
      expect( forEditor.headers.get( 'cache-control' )).toBe( 'private, no-store' )
      expect( forEditor.headers.get( 'cdn-cache-control' )).toBeNull()
      expect( forVisitor ).toContain( TITLE )
      expect( forVisitor ).not.toMatch( /Secret draft|\$alchemy|alchemy-editor/ )
    }
    const mixed = await Promise.all( Array.from({ length: 40 }, ( _, i ) => getText( `/cached?mixed=${i % 4}`, i % 2 ? '' : ana )))
    mixed.forEach(( html, i ) => i % 2 && expect( html ).not.toContain( 'Secret draft' ))
    expect( await getText( '/', boris )).toContain( '<h1>Secret draft</h1>' )
    expect( await getText( '/', boris )).toContain( '<meta name="alchemy-editor">' )
    // Cached and prerendered pages look the same to editors, whose browser then loads the drafts
    for ( const path of [ '/cached', '/static' ])
      expect( await getText( path, ana )).not.toMatch( /Secret draft|alchemy-editor/ )
    expect( await getText( '/api/_alchemy/document?collection=home', ana )).toContain( 'Secret draft' )
    expect( await getText( '/api/_alchemy/document?collection=home' )).not.toContain( 'Secret draft' )
  })
  it( 'stay out of the content files and the public database copy', async () => {
    expect( await readFile( `${site.folder}/content/home.yml`, 'utf8' )).toContain( `title: ${TITLE}` )
    expect( await getText( '/__nuxt_content/home/sql_dump.txt' )).not.toContain( 'Secret draft' )
  })
  it( 'name their author, and notice when someone else was faster', async () => {
    expect( await ( await fetch( `${server.url}/api/_alchemy/drafts`, { headers: { cookie: boris } })).json()).toMatchObject([{ field: 'hero.title', value: 'Secret draft', editorName: 'ana' }])
    expect(( await save( 'From Boris', TITLE, boris )).status ).toBe( 409 )
    expect(( await save( 'From Boris', 'Secret draft', boris )).status ).toBe( 200 )
    const raced = await Promise.all([ save( 'One', 'From Boris', ana ), save( 'Two', 'From Boris', boris ) ])
    expect( raced.map( response => response.status ).sort()).toEqual([ 200, 409 ])
  })
  it( 'are validated and cannot be changed from another website', async () => {
    const tooLong = await save( 'x'.repeat( 41 ), 'Neighbourhood bakery', ana, 'hero.eyebrow' )
    expect( tooLong.status ).toBe( 422 )
    expect(( await tooLong.json()).message ).toBe( 'Too long. Use at most 40 characters.' )
    expect(( await save( 'x', TITLE, ana, 'id' )).status ).toBe( 400 )
    expect(( await save( 'x', 'Come by', ana, 'visit.title', 'https://evil.example' )).status ).toBe( 403 )
    expect(( await send( 'DELETE', 'draft', { id: 'home/home.yml', field: 'hero.title', collection: 'home' }, ana, 'https://evil.example' )).status ).toBe( 403 )
  })
  it( 'disappear when undone or typed back to the published text', async () => {
    expect(( await send( 'DELETE', 'draft', { id: 'home/home.yml', field: 'hero.title', collection: 'home' }, ana )).status ).toBe( 200 )
    expect( await getText( '/', ana )).toContain( `<h1>${TITLE}</h1>` )
    await save( 'Drop in', 'Come by', ana, 'visit.title' )
    await save( 'Come by', 'Drop in', ana, 'visit.title' )
    expect( await ( await fetch( `${server.url}/api/_alchemy/drafts`, { headers: { cookie: ana } })).json()).toEqual([])
  })
})

describe( 'field types', () => {
  const change = ( field: string, value: unknown, previous: unknown, cookie = ana ) => send( 'PATCH', 'field', { id: 'site/site.yml', collection: 'site', field, value, previous }, cookie )
  const getSite = ( cookie = '' ) => getText( '/api/_alchemy/document?collection=site', cookie ).then( JSON.parse )
  it( 'keep their type in drafts, on the page and in calculations', async () => {
    expect(( await change( 'seats', 3, 12 )).status ).toBe( 200 )
    expect(( await change( 'isBooking', false, true )).status ).toBe( 200 )
    expect(( await change( 'season', 'autumn', 'spring' )).status ).toBe( 200 )
    expect(( await change( 'courseStart', '2027-04-02', '2027-03-01' )).status ).toBe( 200 )
    expect( await getSite( ana )).toMatchObject({ seats: 3, isBooking: false, season: 'autumn', courseStart: '2027-04-02' })
    expect( await getSite()).toMatchObject({ seats: 12, isBooking: true, season: 'spring', courseStart: '2027-03-01' })
    const forEditor = await getText( '/', ana )
    for ( const text of [ 'Starts on 2 April 2027', '3 seats left', 'Worth €135 in all', 'Call us to book', 'Season: autumn' ])
      expect( forEditor.replace( /<!--.*?-->/g, '' )).toContain( text )
    const forVisitor = await getText( '/' )
    for ( const text of [ 'Starts on 1 March 2027', '12 seats left', 'Worth €540 in all', 'Book online', 'Season: spring' ])
      expect( forVisitor.replace( /<!--.*?-->/g, '' )).toContain( text )
    // Back to the published value, also when that is a number
    expect(( await change( 'seats', 12, 3 )).status ).toBe( 200 )
    expect( await getSite( ana )).toMatchObject({ seats: 12 })
  })
  it.each([
    [ 'coursePrice', 501, 45, 'Too high. Use 500 or less.' ],
    [ 'coursePrice', '', 45, 'Enter a number.' ],
    [ 'coursePrice', '45', 45, 'Enter a number.' ],
    [ 'coursePrice', true, 45, 'Enter a number.' ],
    [ 'seats', 2.5, 12, 'Enter a whole number.' ],
    [ 'seats', -1, 12, 'Too low. Use 0 or more.' ],
    [ 'season', 'monsoon', 'spring', 'Choose one of the options.' ],
    [ 'isBooking', 'yes', true, 'This value is not valid here.' ],
    [ 'courseStart', '2027-02-30', '2027-03-01', 'Choose a valid date.' ],
    [ 'courseStart', '2025-12-31', '2027-03-01', 'Choose 2026-01-01 or a later date.' ],
    [ 'courseStart', '2027-03-01T10:00:00Z', '2027-03-01', 'Choose a valid date.' ]
  ])( 'refuse %s: %j', async ( field, value, previous, message ) => {
    const response = await change( field, value, previous )
    expect( response.status ).toBe( 422 )
    expect(( await response.json()).message ).toBe( message )
  })
  it( 'refuse groups, lists and missing values', async () => {
    for ( const value of [ {}, [ 1 ], undefined ])
      expect(( await change( 'seats', value, 12 )).status ).toBe( 400 )
  })
  it( 'can be filled in when the content file misses them', async () => {
    const changeNotice = ( value: string, previous: string | null ) => save( value, previous as string, ana, 'notice' )
    const getPage = async ( cookie = '', path = '/' ) => ( await getText( path, cookie )).replace( /<!--.*?-->/g, '' )
    expect( await getPage()).not.toMatch( /Book before|class="notice"/ )
    expect(( await changeNotice( 'Bring an apron', 'Something' )).status ).toBe( 409 )
    expect(( await changeNotice( 'Bring an apron', null )).status ).toBe( 200 )
    expect(( await change( 'bookUntil', '2027-02-20', null )).status ).toBe( 200 )
    expect(( await changeNotice( 'Bring a towel', null )).status ).toBe( 409 )
    expect(( await changeNotice( 'Bring a towel', 'Bring an apron' )).status ).toBe( 200 )
    expect( await getPage( ana )).toContain( '<p class="notice">Bring a towel</p>' )
    // Another language shows the original until someone translates it
    expect( await getPage( ana, '/mk' )).toContain( '<p class="notice">Bring a towel</p>' )
    expect( await getPage( ana )).toContain( 'Book before 20 February 2027' )
    expect( await getPage()).not.toMatch( /Book before|class="notice"/ )
    expect(( await send( 'DELETE', 'draft', { id: 'home/home.yml', field: 'notice', collection: 'home' }, ana )).status ).toBe( 200 )
    expect( await getPage( ana )).not.toContain( 'class="notice"' )
  })
  it( 'keep a time exact and show it in the time zone of the site', async () => {
    expect(( await change( 'openEvening', '2027-07-18T17:30:00Z', '2027-02-18T17:30:00Z' )).status ).toBe( 200 )
    expect(( await getText( '/', ana )).replace( /<!--.*?-->/g, '' )).toMatch( /Open evening: 18 July 2027 at 19:30/ )
    expect(( await getText( '/' )).replace( /<!--.*?-->/g, '' )).toMatch( /Open evening: 18 February 2027 at 18:30/ )
    expect(( await change( 'openEvening', '2027-07-18T17:30', '2027-07-18T17:30:00Z' )).status ).toBe( 422 )
  })
  it( 'follow another time zone, which editors choose for the whole site', async () => {
    expect(( await change( 'timeZone', 'Mars/Olympus', 'Europe/Paris' )).status ).toBe( 422 )
    expect(( await change( 'timeZone', 'Asia/Tokyo', 'Europe/Paris' )).status ).toBe( 200 )
    expect(( await getText( '/', ana )).replace( /<!--.*?-->/g, '' )).toMatch( /Open evening: 19 July 2027 at 02:30/ )
    expect(( await getText( '/' )).replace( /<!--.*?-->/g, '' )).toMatch( /Open evening: 18 February 2027 at 18:30/ )
    expect(( await change( 'timeZone', 'Europe/Paris', 'Asia/Tokyo' )).status ).toBe( 200 )
  })
  it( 'keep a time as it is written, without a time zone', async () => {
    for ( const value of [ '2027-05-08T17:30:00Z', '2027-05-08T25:00', '2027-02-30T09:00', '2027-05-08' ])
      expect(( await change( 'market', value, null )).status ).toBe( 422 )
    expect(( await change( 'market', '2027-05-08T09:00', null )).status ).toBe( 200 )
    expect(( await getText( '/', ana )).replace( /<!--.*?-->/g, '' )).toContain( 'Next market: 8 May 2027 at 09:00' )
  })
  it( 'describe their control for the editor', async () => {
    const { fields, settings } = JSON.parse( await getText( '/api/_alchemy/fields', ana ))
    expect( settings ).toEqual([ 'site' ])
    expect( fields.site ).toMatchObject([
      { kind: 'date', field: 'courseStart', label: 'Next baking course', min: '2026-01-01' },
      { kind: 'number', field: 'coursePrice', min: 0, max: 500 },
      { kind: 'number', field: 'seats', step: 1 },
      { kind: 'switch', field: 'isBooking' },
      { kind: 'select', field: 'season', label: 'Season', options: [ 'spring', 'summer', 'autumn', 'winter' ], labels: 'seasons' },
      { kind: 'datetime', field: 'openEvening' },
      { kind: 'datetime', field: 'market', isAsWritten: true },
      { kind: 'date', field: 'bookUntil' },
      { kind: 'number', field: 'discount', canRemove: true },
      { kind: 'list', field: 'topics', min: 1, max: 6 },
      { kind: 'timezone', field: 'timeZone', label: 'Time zone' }
    ])
    expect( fields.home.find(( field: { field: string }) => field.field === 'notice' )).toMatchObject({ kind: 'text', canRemove: true })
    expect( fields.home.map(( field: { kind: string }) => field.kind )).toEqual([ 'text', 'textarea', 'text', 'image', 'text', 'text', 'text', 'list', 'file', 'text', 'link', 'list', 'image', 'text', 'textarea' ])
  })
})

describe( 'settings', () => {
  const setPrice = ( value: number, previous: number ) => send( 'PATCH', 'field', { id: 'site/site.yml', collection: 'site', field: 'coursePrice', value, previous }, ana )
  it( 'count as published on the server, until the project asks for drafts', async () => {
    expect(( await setPrice( 50, 45 )).status ).toBe( 200 )
    for ( const cookie of [ '', ana ])
      expect( JSON.parse( await getText( '/order-final', cookie ))).toEqual({ count: 12, total: 540 })
    expect( JSON.parse( await getText( '/order-draft', ana ))).toMatchObject({ coursePrice: 50 })
    expect( await getText( '/order-draft', ana )).not.toContain( '$alchemy' )
    expect( JSON.parse( await getText( '/order-draft?for=visitor' ))).toMatchObject({ coursePrice: 45 })
    expect(( await setPrice( 45, 50 )).status ).toBe( 200 )
  })
  it( 'say that they are changed in one place', async () => {
    expect( JSON.parse( await getText( '/api/_alchemy/document?collection=site', ana )).$alchemy.isShared ).toBe( true )
    expect( JSON.parse( await getText( '/api/_alchemy/document?collection=home', ana )).$alchemy.isShared ).toBeUndefined()
  })
})

describe( 'what search engines get', () => {
  const setText = ( collection: string, id: string, field: string, value: string | null, previous: string | null ) => send( 'PATCH', 'field', { id, field, value, previous, collection }, ana )
  const getHead = async ( path: string, cookie = '' ) => ( await getText( path, cookie )).match( /<head>[^]*<\/head>/ )![0]
  it( 'is what the page says, until an editor writes something else', async () => {
    expect( await getHead( '/' )).toContain( `<title>${TITLE}</title>` )
    expect(( await setText( 'home', 'home/home.yml', 'seo.title', 'Bakery in town', null )).status ).toBe( 200 )
    expect(( await setText( 'home', 'home/home.yml', 'seo.description', 'Open "daily"', null )).status ).toBe( 200 )
    const head = await getHead( '/', ana )
    expect( head.match( /<title>.*?<\/title>/g )).toEqual([ '<title>Bakery in town</title>' ])
    expect( head.match( /<meta name="description"[^>]*>/g )).toEqual([ '<meta name="description" content="Open &quot;daily&quot;">' ])
    expect( head ).toContain( '<meta property="og:title" content="Bakery in town">' )
    expect( await getHead( '/' )).not.toContain( 'Bakery in town' )
    // Its own words are better than those of another language
    expect( await getHead( '/mk', ana )).toContain( '<title>Добар леб</title>' )
    expect( JSON.parse( await getText( '/api/_alchemy/document?collection=home&locale=mk', ana )).$alchemy.missing ).not.toContain( 'seo.title' )
    expect(( await setText( 'home', 'home/home.yml', 'seo.title', null, 'Bakery in town' )).status ).toBe( 200 )
    expect( await getHead( '/', ana )).toContain( `<title>${TITLE}</title>` )
    expect(( await setText( 'home', 'home/home.yml', 'seo.description', null, 'Open "daily"' )).status ).toBe( 200 )
  })
  it( 'includes a picture for shared links, which other languages use until they have their own', async () => {
    const [ first, second ] = await Promise.all([ '#336699', '#996633' ].map( async color => upload( await createPicture( color, 1600, 1200 ).png().toBuffer(), ana, server.url, '?for=sharing' )))
    expect( first!.path ).toMatch( /^\/images\/[0-9a-f]{16}-1200x630\.jpg$/ )
    const file = await fetch( server.url + first!.path, { headers: { cookie: ana } })
    expect( file.headers.get( 'content-type' )).toBe( 'image/jpeg' )
    expect(( await fetch( server.url + first!.path )).status ).toBe( 404 )
    const getPictures = async ( path: string, cookie = ana ) => [ ...( await getHead( path, cookie )).matchAll( /<meta property="og:image" content="([^"]*)">/g ) ].map( match => new URL( match[1]! ).pathname )
    expect( await getPictures( '/' )).toEqual([])
    expect(( await setText( 'home', 'home/home.yml', 'seo.image', first!.path, null )).status ).toBe( 200 )
    expect( await getHead( '/', ana )).toMatch( /<meta property="og:image" content="https?:\/\/[^/]+\/images\// )
    for ( const tag of [ '<meta property="og:image:type" content="image/jpeg">', '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">', '<meta name="twitter:card" content="summary_large_image">' ])
      expect( await getHead( '/', ana )).toContain( tag )
    expect( await getPictures( '/', '' )).toEqual([])
    expect( await getPictures( '/mk' )).toEqual([ first!.path ])
    expect(( await setText( 'home_mk', 'home_mk/mk/home.yml', 'seo.image', second!.path, null )).status ).toBe( 200 )
    expect([ await getPictures( '/' ), await getPictures( '/mk' ) ]).toEqual([ [ first!.path ], [ second!.path ] ])
    expect(( await setText( 'home', 'home/home.yml', 'seo.image', 'https://evil.example/pixel.png', first!.path )).status ).toBe( 422 )
    for ( const [ collection, id ] of [ [ 'home', 'home/home.yml' ], [ 'home_mk', 'home_mk/mk/home.yml' ] ])
      expect(( await send( 'DELETE', 'draft', { id, field: 'seo.image', collection }, ana )).status ).toBe( 200 )
  })
  it( 'has a picture on a Markdown page too', async () => {
    const { path } = await upload( await createPicture( '#557755', 1200, 900 ).png().toBuffer(), ana, server.url, '?for=sharing' )
    expect(( await setText( 'story', 'story/story.md', 'seo.image', path, null )).status ).toBe( 200 )
    expect( await getHead( '/story', ana )).toContain( `${path}">` )
    expect(( await send( 'DELETE', 'draft', { id: 'story/story.md', field: 'seo.image', collection: 'story' }, ana )).status ).toBe( 200 )
  })
  it( 'can be written for a page without any other content, in each language', async () => {
    expect( await getHead( '/news' )).toContain( '<title>News</title>' )
    expect(( await setText( 'newsOverview', 'newsOverview/news-overview.yml', 'seo.title', 'All our news', null )).status ).toBe( 200 )
    expect( await getHead( '/news', ana )).toContain( '<title>All our news</title>' )
    expect( await getHead( '/mk/news', ana )).toContain( '<title>Новости</title>' )
    expect(( await setText( 'newsOverview_mk', 'newsOverview_mk/mk/news-overview.yml', 'seo.title', 'Сите новости', null )).status ).toBe( 200 )
    expect( await getHead( '/mk/news', ana )).toContain( '<title>Сите новости</title>' )
    for ( const [ collection, id ] of [ [ 'newsOverview', 'newsOverview/news-overview.yml' ], [ 'newsOverview_mk', 'newsOverview_mk/mk/news-overview.yml' ] ])
      expect(( await send( 'DELETE', 'draft', { id, field: 'seo.title', collection }, ana )).status ).toBe( 200 )
  })
  it( 'comes from the page itself when that is Markdown', async () => {
    const head = await getHead( '/story' )
    expect( head ).toContain( '<title>About our bakery</title>' )
    expect( head ).toMatch( /<meta name="description" content="We bake in a small courtyard/ )
  })
})

describe( 'removing', () => {
  const change = ( field: string, value: unknown, previous: unknown ) => send( 'PATCH', 'field', { id: 'site/site.yml', collection: 'site', field, value, previous }, ana )
  it( 'works only where the schema allows it', async () => {
    expect(( await change( 'discount', null, 10 )).status ).toBe( 200 )
    expect( await getText( '/', ana )).not.toContain( 'early birds' )
    expect( await getText( '/' )).toContain( 'early birds' )
    expect(( await change( 'discount', 20, null )).status ).toBe( 200 )
    expect(( await change( 'discount', 10, 20 )).status ).toBe( 200 )
    const refused = await change( 'coursePrice', null, 45 )
    expect( refused.status ).toBe( 422 )
    expect(( await refused.json()).message ).toBe( 'This needs a value.' )
  })
})

describe( 'lists', () => {
  const home   = { id: 'home/home.yml', field: 'faq', collection: 'home' }
  const list   = ( change: object, cookie = ana, origin?: string ) => send( 'PATCH', 'list', { ...home, ...change }, cookie, origin )
  const getFaq = async ( cookie = '' ) => ( JSON.parse( await getText( '/api/_alchemy/document?collection=home', cookie )) as { faq: { id: string, question: string }[] }).faq
  it( 'give items an id for editors only', async () => {
    expect(( await getFaq( ana )).map( item => item.id )).toEqual([ 'item-1', 'item-2' ])
    expect(( await getFaq()).map( item => item.id )).toEqual([ undefined, undefined ])
    expect( await getText( '/' )).not.toMatch( /\$alchemy|item-1/ )
  })
  it( 'keep changes of two editors to different items', async () => {
    const edit  = ( item: string, value: string, previous: string, cookie: string ) => send( 'PATCH', 'field', { ...home, field: `faq.${item}.question`, value, previous }, cookie )
    expect(( await list({ action: 'move', item: 'item-2', before: 'item-1' })).status ).toBe( 200 )
    const [ first, second ] = await Promise.all([ edit( 'item-1', 'Gluten?', 'Gluten-free?', ana ), edit( 'item-2', 'Ahead?', 'Order ahead?', boris ) ])
    expect([ first.status, second.status ]).toEqual([ 200, 200 ])
    expect(( await getFaq( ana )).map( item => item.question )).toEqual([ 'Ahead?', 'Gluten?' ])
    expect(( await getFaq()).map( item => item.question )).toEqual([ 'Gluten-free?', 'Order ahead?' ])
    expect(( await edit( 'item-1', 'Late', 'Gluten-free?', boris )).status ).toBe( 409 )
  })
  it( 'add valid items only', async () => {
    const refused = await list({ action: 'add', value: { question: '', answer: 'x'.repeat( 401 ), updated: '' } })
    expect( refused.status ).toBe( 422 )
    expect(( await refused.json()).data.problems ).toEqual({ question: 'This text can\'t be empty.', answer: 'Too long. Use at most 400 characters.' })
    const added = await list({ action: 'add', value: { id: 'mine', question: 'New?', answer: ' Yes ', secret: 1, $alchemy: {} } })
    const items = ( await added.json()).value
    expect( items ).toHaveLength( 3 )
    expect( items[2] ).toEqual({ id: expect.stringMatching( /^[\da-f]{8}$/ ), question: 'New?', answer: 'Yes', $alchemy: { id: 'home/home.yml', collection: 'home', path: `faq.${items[2].id}` } })
    expect( await getText( '/', ana )).toContain( '<h3>New?</h3>' )
    expect( await getText( '/' )).not.toContain( 'New?' )
    await list({ action: 'add', value: { question: 'Four?', answer: 'Yes' } })
    await list({ action: 'add', value: { question: 'Five?', answer: 'Yes' } })
    const full = await list({ action: 'add', value: { question: 'Six?', answer: 'Yes' } })
    expect(( await full.json()).message ).toBe( 'This list can have at most 5 items.' )
  })
  it( 'bring a removed item back to its place, once', async () => {
    const before   = await getFaq( ana )
    const { undo } = await ( await list({ action: 'remove', item: 'item-1' })).json()
    expect( await getFaq( ana )).toHaveLength( before.length - 1 )
    expect(( await list({ action: 'restore', item: undo }, '' )).status ).toBe( 401 )
    expect(( await list({ action: 'restore', item: 'guess' })).status ).toBe( 409 )
    expect(( await list({ action: 'restore', item: undo, id: 'site/site.yml', field: 'topics', collection: 'site' })).status ).toBe( 409 )
    await list({ action: 'add', value: { question: 'Full?', answer: 'Yes' } })
    expect(( await list({ action: 'restore', item: undo })).status ).toBe( 422 )
    const added = ( await getFaq( ana )).find( item => item.question === 'Full?' )!
    await list({ action: 'remove', item: added.id })
    expect(( await list({ action: 'restore', item: undo })).status ).toBe( 200 )
    expect( await getFaq( ana )).toEqual( before )
    await list({ action: 'remove', item: before.at( -1 )!.id })
    expect(( await list({ action: 'restore', item: undo })).status ).toBe( 409 )
  })
  it( 'refuse visitors, other sites, unknown lists and items that are gone', async () => {
    expect(( await list({ action: 'remove', item: 'item-1' }, '' )).status ).toBe( 401 )
    expect(( await list({ action: 'remove', item: 'item-1' }, ana, 'https://evil.example' )).status ).toBe( 403 )
    expect(( await list({ action: 'remove', item: 'nope' })).status ).toBe( 409 )
    expect(( await list({ action: 'move', item: 'item-1', before: 'nope' })).status ).toBe( 409 )
    expect(( await list({ action: 'empty' })).status ).toBe( 400 )
    expect(( await list({ action: 'remove' })).status ).toBe( 400 )
    for ( const field of [ 'hero', 'hero.title', '__proto__', 'faq.item-1' ])
      expect(( await list({ action: 'remove', item: 'item-1', field })).status ).toBe( 400 )
    expect(( await send( 'PATCH', 'field', { ...home, field: 'faq.item-1.id', value: 'x', previous: 'item-1' }, ana )).status ).toBe( 400 )
    expect(( await send( 'PATCH', 'field', { ...home, field: 'faq', value: 'x', previous: null }, ana )).status ).toBe( 400 )
  })
  it( 'are undone as a whole', async () => {
    const drafts = await ( await fetch( `${server.url}/api/_alchemy/drafts`, { headers: { cookie: ana } })).json()
    expect( drafts.filter(( draft: { field: string }) => draft.field.startsWith( 'faq' ))).toHaveLength( 1 )
    expect(( await send( 'DELETE', 'draft', home, ana )).status ).toBe( 200 )
    expect(( await getFaq( ana )).map( item => item.question )).toEqual([ 'Gluten-free?', 'Order ahead?' ])
  })
  it( 'of single values go by position and value', async () => {
    const topics = ( change: object ) => send( 'PATCH', 'list', { id: 'site/site.yml', field: 'topics', collection: 'site', ...change }, ana )
    expect(( await ( await topics({ action: 'add', value: ' Baking ' })).json()).value ).toEqual([ 'Sourdough', 'Shaping', 'Baking' ])
    expect(( await ( await topics({ action: 'move', item: '2', previous: 'Baking', before: '0' })).json()).value ).toEqual([ 'Baking', 'Sourdough', 'Shaping' ])
    expect(( await topics({ action: 'remove', item: '2', previous: 'Baking' })).status ).toBe( 409 )
    expect(( await topics({ action: 'remove', item: '0', previous: 'Baking' })).status ).toBe( 200 )
    expect(( await send( 'PATCH', 'field', { id: 'site/site.yml', collection: 'site', field: 'topics.1', value: 'Folding', previous: 'Shaping' }, ana )).status ).toBe( 200 )
    expect(( await topics({ action: 'remove', item: '0', previous: 'Sourdough' })).status ).toBe( 200 )
    const last = await topics({ action: 'remove', item: '0', previous: 'Folding' })
    expect(( await last.json()).message ).toBe( 'This list needs at least 1 item.' )
    expect( await getText( '/', ana )).toContain( 'Folding' )
    expect( await getText( '/' )).not.toContain( 'Folding' )
  })
})

describe( 'undo', () => {
  const title      = { id: 'home/home.yml', field: 'visit.title', collection: 'home' }
  const translated = { id: 'home_mk/mk/home.yml', field: 'hero.lead', collection: 'home_mk' }
  const getDrafts  = async () => await ( await fetch( `${server.url}/api/_alchemy/drafts`, { headers: { cookie: ana } })).json() as { field: string, value: unknown }[]
  const getKey     = async ( response: Promise<Response> ) => ( await ( await response ).json()).revert as string
  const change     = ( body: object, cookie = ana ) => getKey( send( 'PATCH', 'field', body, cookie ))
  const undo       = ( key: string, cookie = ana, origin = server.url ) => send( 'POST', 'undo', { key }, cookie, origin )
  it( 'takes back the last change, and makes it again', async () => {
    const before = await getDrafts()
    const first  = await change({ ...title, value: 'Drop in', previous: 'Come by' })
    const second = await change({ ...title, value: 'Walk in', previous: 'Drop in' })
    const redo   = await getKey( undo( second ))
    expect( await getText( '/', ana )).toContain( 'Drop in' )
    await getKey( undo( redo ))
    expect( await getText( '/', ana )).toContain( 'Walk in' )
    // The first change is not the last one any more, and a key works once
    expect(( await undo( first )).status ).toBe( 409 )
    expect(( await undo( second )).status ).toBe( 409 )
    await send( 'DELETE', 'draft', title, ana )
    expect( await getDrafts()).toEqual( before )
  })
  it( 'makes a first translation untranslated again', async () => {
    const before = await getDrafts()
    const key    = await change({ ...translated, value: 'Три состојки', previous: null })
    expect( await getText( '/mk', ana )).toContain( 'Три состојки' )
    await getKey( undo( key ))
    expect( await getText( '/mk', ana )).toContain( 'Three ingredients' )
    expect( await getDrafts()).toEqual( before )
  })
  it( 'takes back what was done with a list', async () => {
    const key = await getKey( send( 'PATCH', 'list', { id: 'home/home.yml', field: 'topics', collection: 'home', item: 'rye', action: 'remove' }, ana ))
    expect( await getText( '/', ana )).not.toContain( '>Rye<' )
    await getKey( undo( key ))
    expect( await getText( '/', ana )).toContain( '>Rye<' )
  })
  it( 'has no key when nothing changed', async () => {
    expect( await change({ ...title, value: 'Come by', previous: 'Come by' })).toBeUndefined()
  })
  it( 'is only for the one who made the change', async () => {
    const key = await change({ ...title, value: 'Drop in', previous: 'Come by' })
    expect(( await undo( key, '' )).status ).toBe( 401 )
    expect(( await undo( key, ana, 'https://evil.example' )).status ).toBe( 403 )
    expect(( await undo( key, boris )).status ).toBe( 409 )
    expect(( await undo( 'guess' )).status ).toBe( 409 )
    expect(( await send( 'POST', 'undo', {}, ana )).status ).toBe( 400 )
    await send( 'DELETE', 'draft', title, ana )
  })
})

describe( 'the list of what is left to do', () => {
  const getTodo = async ( cookie = ana ) => JSON.parse( await getText( '/api/_alchemy/todo', cookie )) as TodoPage[]
  it( 'is for editors only', async () => {
    expect(( await fetch( `${server.url}/api/_alchemy/todo` )).status ).toBe( 401 )
  })
  it( 'has what isn\'t translated, by page and language', async () => {
    const pages = await getTodo()
    const home  = pages.find( page => page.collection === 'home_mk' )!
    expect( home ).toMatchObject({ name: 'home', locale: 'mk', tasks: [{ kind: 'translate' }] })
    expect( home.tasks[0]!.fields ).toEqual( expect.arrayContaining([ 'hero.lead', 'visit.title', 'topics.oven.name' ]))
    // Dates follow the main language, and so do the words for search engines
    expect( home.tasks[0]!.fields.filter( field => /updated|seo/.test( field ))).toEqual([])
    expect( pages.find( page => page.id === 'news_mk/news/oven.md' )).toMatchObject({ path: '/news/oven', title: 'New oven', isUntouched: true, tasks: [{ kind: 'translate', fields: [ 'title', 'summary', 'body' ] }] })
    expect( pages.filter( page => page.locale === 'en' && page.name === 'news' )).toEqual([])
  })
  it( 'follows the drafts: placeholders, pictures and links to pages that are gone', async () => {
    const home   = { id: 'home/home.yml', collection: 'home' }
    const oven   = { id: 'news/news/oven.md', collection: 'news' }
    const change = ( field: string, value: unknown, reference = home, previous: unknown = null ) => send( 'PATCH', 'field', { ...reference, field, value, previous }, ana )
    const find   = async () => ( await getTodo()).find( page => page.id === home.id )?.tasks ?? []
    await change( 'notice', 'Call [PHONE]' )
    await change( 'noticeLink', '/news/oven' )
    await change( 'hero.photo', '/loaf.svg' )
    expect(( await find()).map( task => task.kind ).sort()).toEqual([ 'describe', 'fill' ])
    expect(( await change( 'published', false, oven, true )).status ).toBe( 200 )
    expect( await find()).toContainEqual({ cue: '/news/oven', kind: 'link', quote: '/news/oven', state: 'hidden', fields: [ 'noticeLink' ] })
    // What is hidden can wait
    expect(( await getTodo()).filter( page => page.path === '/news/oven' )).toEqual([])
    await send( 'DELETE', 'draft', { ...oven, field: 'published' }, ana )
    await change( 'noticeLink', '/news/never', home, '/news/oven' )
    expect( await find()).toContainEqual({ cue: '/news/never', kind: 'link', quote: '/news/never', state: 'deleted', fields: [ 'noticeLink' ] })
    await change( 'notice', 'Call us', home, 'Call [PHONE]' )
    await change( 'hero.photoAlt', 'A loaf' )
    expect(( await find()).map( task => task.kind )).toEqual([ 'link' ])
    // Needed, so an empty one is a task
    await change( 'hero.eyebrow', '', home, 'Neighbourhood bakery' )
    expect( await find()).toContainEqual({ kind: 'fill', quote: 'Hero, eyebrow', fields: [ 'hero.eyebrow' ] })
    await send( 'DELETE', 'draft', { ...home, field: 'hero.eyebrow' }, ana )
    for ( const field of [ 'notice', 'noticeLink', 'hero.photo', 'hero.photoAlt' ])
      await send( 'DELETE', 'draft', { ...home, field }, ana )
    expect( await find()).toEqual([])
  })
})

describe( 'finding words on the site', () => {
  const look = async ( words: string, cookie = ana ) => JSON.parse( await getText( `/api/_alchemy/find?words=${encodeURIComponent( words )}`, cookie )) as FoundPage[]
  it( 'is for editors only, and needs more than a letter', async () => {
    expect(( await fetch( `${server.url}/api/_alchemy/find?words=bread` )).status ).toBe( 401 )
    for ( const query of [ '', '?words=a', `?words=${'a'.repeat( 201 )}`, '?words=aa&words=bb' ])
      expect(( await fetch( `${server.url}/api/_alchemy/find${query}`, { headers: { cookie: ana } })).status ).toBe( 400 )
  })
  it( 'says where they are, in every language', async () => {
    expect( await look( 'worth getting' )).toEqual([{ id: 'home/home.yml', collection: 'home', name: 'home', locale: 'en', places: [{ field: 'hero.title', words: 'worth getting', after: ' up for', before: 'Bread ' }] }])
    expect( await look( 'ДОБАР' )).toMatchObject([{ collection: 'home_mk', locale: 'mk', places: [{ field: 'hero.title', words: 'Добар' }] }])
    expect(( await look( 'new oven' )).filter( page => page.name === 'news' )).toMatchObject([{ path: '/news/oven', locale: 'en', title: 'New oven' }])
    expect( await look( 'nowhere at all' )).toEqual([])
  })
  it( 'follows the drafts', async () => {
    const home = { id: 'home/home.yml', collection: 'home', field: 'notice' }
    await send( 'PATCH', 'field', { ...home, value: 'Zebra bread', previous: null }, ana )
    expect( await look( 'zebra' )).toMatchObject([{ id: home.id, places: [{ field: 'notice' }] }])
    await send( 'DELETE', 'draft', home, ana )
    expect( await look( 'zebra' )).toEqual([])
  })
})

describe( 'languages', () => {
  it( 'have their own words in a list', async () => {
    const getTopics = async ( path: string ) => [ ...( await getText( path )).match( /<ul class="topics[^]*?<\/ul>/ )![0].matchAll( /<span[^>]*>([^<]+)/g ) ].map( match => match[1] )
    expect( await getTopics( '/' )).toEqual([ 'Rye', 'Oven' ])
    // The one without a translation shows the original, in its place
    expect( await getTopics( '/mk' )).toEqual([ 'Рж', 'Oven' ])
  })
  const mk      = { id: 'home_mk/mk/home.yml', collection: 'home_mk' }
  const getHome = async ( cookie = '', query = 'collection=home&locale=mk' ) => JSON.parse( await getText( `/api/_alchemy/document?${query}`, cookie )) as {
    faq:      { id: string, question: string, answer: string, $alchemy?: { missing: string[], original: { question: string } } }[]
    hero:     { lead: string, title: string }
    $alchemy: { id: string, missing: string[], collection: string, original: { hero: { title: string } } }
  }
  it( 'show visitors the main language where a translation is missing', async () => {
    const html = await getText( '/mk' )
    expect( html ).toContain( '<h1>Добар леб</h1>' )
    expect( html ).toContain( 'Three ingredients, one slow night.' )
    expect( html ).toMatch( /<h3>Без глутен\?<\/h3><div>Not yet\.<\/div>/ )
    expect( html ).toContain( 'Order ahead?' )
    expect( html ).toContain( 'Слободни места: 12' )
    expect( html ).toContain( 'Сезона: пролет' )
    expect( html ).not.toMatch( /\$alchemy|Not translated/ )
    expect( await getText( '/' )).toContain( `<h1>${TITLE}</h1>` )
  })
  it( 'tell editors what is missing, and give them the original', async () => {
    const { faq, $alchemy } = await getHome( ana )
    expect( $alchemy ).toMatchObject({ ...mk, original: { hero: { title: TITLE } } })
    expect( $alchemy.missing ).toEqual([ 'hero.lead', 'hero.eyebrow', 'visit.title', 'visit.hours', 'faq.item-1.answer', 'faq.item-2.question', 'faq.item-2.answer', 'faq.item-2.updated', 'topics.oven.name' ])
    expect( faq[0]!.$alchemy ).toMatchObject({ missing: [ 'answer' ], original: { question: 'Gluten-free?' } })
    expect( await getHome( '' )).not.toHaveProperty( '$alchemy' )
    expect(( await getHome( ana, 'collection=home&locale=en' )).$alchemy ).toEqual({ id: 'home/home.yml', collection: 'home' })
  })
  it( 'keep a draft in one language', async () => {
    const saved = await send( 'PATCH', 'field', { ...mk, field: 'hero.lead', value: 'Три состојки.', previous: null }, ana )
    expect( saved.status ).toBe( 200 )
    expect( await getText( '/mk', ana )).toContain( 'Три состојки.' )
    expect(( await getHome( ana )).$alchemy.missing ).not.toContain( 'hero.lead' )
    expect( await getText( '/mk' )).not.toContain( 'Три состојки.' )
    expect( await getText( '/', ana )).not.toContain( 'Три состојки.' )
    expect(( await send( 'DELETE', 'draft', { ...mk, field: 'hero.lead' }, ana )).status ).toBe( 200 )
  })
  it( 'say which one a page is written in', async () => {
    const getLocales = async ( query: string ) => JSON.parse( await getText( `/api/_alchemy/document?${query}` )).$locales
    expect( await getLocales( 'collection=home&locale=mk' )).toEqual([ 'en', 'mk' ])
    expect( await getLocales( 'collection=news&path=/news/oven&locale=mk' )).toEqual([ 'en' ])
    expect( await getLocales( 'collection=site' )).toBeUndefined()
    // Screen readers and search engines are told when a text is in another language
    expect( await getText( '/mk/news/oven' )).toContain( '<main lang="en" class="page">' )
    for ( const path of [ '/news/oven', '/mk/news/winter' ])
      expect( await getText( path )).toContain( '<main class="page">' )
  })
  it( 'show editors the newest text of the main language, but not visitors', async () => {
    const lead = 'Three ingredients, one slow night.'
    const edit = ( value: string, previous: string ) => send( 'PATCH', 'field', { id: 'home/home.yml', collection: 'home', field: 'hero.lead', value, previous }, ana )
    expect(( await edit( 'Newer lead', lead )).status ).toBe( 200 )
    expect(( await getHome( ana )).hero.lead ).toBe( 'Newer lead' )
    expect(( await getHome()).hero.lead ).toBe( lead )
    expect(( await edit( lead, 'Newer lead' )).status ).toBe( 200 )
  })
  it( 'translate one field of an item at a time', async () => {
    const translate = ( field: string, value: string, previous: string | null = null ) => send( 'PATCH', 'field', { ...mk, field, value, previous }, ana )
    expect(( await translate( 'faq.item-2.question', 'Нарачка?' )).status ).toBe( 200 )
    const { faq } = await getHome( ana )
    expect( faq ).toMatchObject([{ id: 'item-1' }, { id: 'item-2', question: 'Нарачка?', answer: 'By phone.', $alchemy: { missing: [ 'answer', 'updated' ] } }])
    expect(( await getHome()).faq[1]!.question ).toBe( 'Order ahead?' )
    expect(( await translate( 'faq.item-2.question', 'Друго' )).status ).toBe( 409 )
    // Only items the main language has
    for ( const item of [ 'item-9', '0', '__proto__' ])
      expect(( await translate( `faq.${item}.question`, 'x' )).status ).toBe( 409 )
  })
  it( 'follow the items and the order of the main language', async () => {
    const main   = { id: 'home/home.yml', collection: 'home', field: 'faq' }
    const getIds = async () => ( await getHome( ana )).faq.map( item => item.id )
    expect(( await send( 'PATCH', 'list', { ...main, action: 'move', item: 'item-2', before: 'item-1' }, ana )).status ).toBe( 200 )
    expect( await getIds()).toEqual([ 'item-2', 'item-1' ])
    expect(( await send( 'PATCH', 'list', { ...main, action: 'remove', item: 'item-2' }, ana )).status ).toBe( 200 )
    expect( await getIds()).toEqual([ 'item-1' ])
    for ( const change of [ { action: 'remove', item: 'item-1' }, { action: 'move', item: 'item-1' }, { action: 'add', value: { question: 'a', answer: 'b' } }])
      expect(( await send( 'PATCH', 'list', { ...mk, field: 'faq', ...change }, ana )).status ).toBe( 400 )
    for ( const reference of [ main, { ...mk, field: 'faq' }])
      expect(( await send( 'DELETE', 'draft', reference, ana )).status ).toBe( 200 )
  })
  it( 'translate a page that has no file yet', async () => {
    const saved = await send( 'PATCH', 'field', { id: 'late_mk/mk/late.yml', collection: 'late_mk', field: 'title', value: 'Доцна', previous: null }, ana )
    const query = 'collection=late&locale=mk'
    expect( JSON.parse( await getText( `/api/_alchemy/document?${query}` ))).toMatchObject({ title: 'Late', isOpen: true, note: 'Ring twice' })
    expect( saved.status ).toBe( 200 )
    const preview = JSON.parse( await getText( `/api/_alchemy/document?${query}`, ana ))
    expect( preview ).toMatchObject({ title: 'Доцна', text: 'Until ten', isOpen: false })
    expect( preview.note ).toBe( 'Ring twice' )
    expect( preview.$alchemy.missing ).toEqual([ 'text', 'note' ])
    for ( const id of [ 'late_mk/mk/other.yml', 'late_mk/late.yml', 'late/late.yml' ])
      expect(( await send( 'PATCH', 'field', { id, collection: 'late_mk', field: 'title', value: 'x', previous: null }, ana )).status ).toBe( 404 )
    expect(( await send( 'DELETE', 'draft', { id: 'late_mk/mk/late.yml', collection: 'late_mk', field: 'title' }, ana )).status ).toBe( 200 )
  })
  it( 'keep the original title when their file has none', async () => {
    const load = async ( query: string ) => JSON.parse( await getText( `/api/_alchemy/document?${query}`, ana ))
    const early = await load( 'collection=early&locale=mk' )
    expect( early ).toMatchObject({ title: 'Early', text: 'Од седум' })
    expect( early.$alchemy.missing ).toEqual([ 'title' ])
    expect(( await load( 'collection=pages&locale=mk&path=/mk/plain' )).title ).toBe( 'Plain' )
  })
  it( 'find a page by its address, with or without the language', async () => {
    const getPage = async ( path: string, locale: string ) => ( JSON.parse( await getText( `/api/_alchemy/document?collection=pages&locale=${locale}&path=${path}` )) as { title: string }).title
    expect( await getPage( '/about', 'en' )).toBe( 'About us' )
    expect( await getPage( '/about', 'mk' )).toBe( 'За нас' )
    expect( await getPage( '/mk/about', 'mk' )).toBe( 'За нас' )
    expect( await getPage( '/mk/team', 'mk' )).toBe( 'Team' )
    expect( await getPage( '/about', 'xx' )).toBe( 'About us' )
    expect(( await fetch( `${server.url}/api/_alchemy/document?collection=pages&locale=mk&path=/none` )).status ).toBe( 404 )
  })
})

describe( 'images', () => {
  const find = ( path: string, cookie = '' ) => fetch( server.url + path, { headers: { cookie } })
  it( 'can only be uploaded by editors, on this site', async () => {
    const photo = await createPhoto()
    expect(( await upload( photo, '' )).status ).toBe( 401 )
    expect(( await upload( photo, ana, 'https://evil.example' )).status ).toBe( 403 )
    expect(( await upload( Buffer.from( '<svg xmlns="http://www.w3.org/2000/svg"/>' ))).status ).toBe( 415 )
    expect(( await upload( Buffer.alloc( 0 ))).status ).toBe( 411 )
    expect(( await upload( Buffer.alloc( 21 * 1024 * 1024 ))).status ).toBe( 413 )
    expect(( await find( '/api/_alchemy/images' )).status ).toBe( 401 )
  })
  it( 'stay with the editors until they are published', async () => {
    const { path } = await upload( await createPhoto())
    expect( path ).toMatch( /^\/images\/[0-9a-f]{16}-1200x2400\.webp$/ )
    const own = await find( path, boris )
    expect( own.status ).toBe( 200 )
    expect( Object.fromEntries( own.headers )).toMatchObject({ 'content-type': 'image/webp', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' })
    expect(( await find( path )).status ).toBe( 404 )
    const gallery = await ( await find( '/api/_alchemy/images', ana )).json()
    expect([ gallery[0], gallery.at( -1 ) ]).toEqual([ { path, uses: [], isDraft: true, canDelete: true }, { path: '/loaf.svg', uses: [], isDraft: false, canDelete: false } ])
    expect(( await save( path, null as never, ana, 'hero.photo' )).status ).toBe( 200 )
    expect(( await save( 'A "dark" loaf', null as never, ana, 'hero.photoAlt' )).status ).toBe( 200 )
    // Drafts count too
    expect(( await ( await find( '/api/_alchemy/images', ana )).json())[0].uses ).toEqual([{ name: 'home', description: 'A "dark" loaf' }])
    const html = await getText( '/', ana )
    expect( html ).toContain( `<img class="photo" width="1200" height="2400" src="${path}" alt="A &quot;dark&quot; loaf">` )
    expect( await getText( '/' )).not.toContain( 'class="photo"' )
    for ( const field of [ 'hero.photo', 'hero.photoAlt' ])
      expect(( await send( 'DELETE', 'draft', { id: 'home/home.yml', collection: 'home', field }, ana )).status ).toBeLessThan( 300 )
  })
  it( 'can be cropped, which makes another one', async () => {
    const photo = await createPicture( '#225544', 800, 400 ).png().toBuffer()
    const edit  = '?crop=0.5,0,0.5,1&light=100&turns=0'
    const whole = await upload( photo )
    const part  = await upload( photo, ana, server.url, edit )
    expect( part.path ).toMatch( /-400x400\.webp$/ )
    expect(( await find( whole.path, ana )).status ).toBe( 200 )
    expect(( await upload( photo, '', server.url, edit )).status ).toBe( 401 )
    expect(( await upload( photo, ana, server.url, '?crop=0,0,9,9&light=100&turns=0' )).status ).toBe( 400 )
  })
  it( 'can be deleted while nothing uses them', async () => {
    const { path } = await upload( await createPicture( '#654321' ).png().toBuffer())
    const remove   = ( image: string, cookie = ana, origin = server.url ) => send( 'DELETE', 'image', { path: image }, cookie, origin )
    expect(( await remove( path, '' )).status ).toBe( 401 )
    expect(( await remove( path, ana, 'https://evil.example' )).status ).toBe( 403 )
    for ( const other of [ '/loaf.svg', `/other${path}`, `${path}/../../nuxt.config.ts` ])
      expect(( await remove( other )).status, other ).toBe( 404 )
    // Not while a draft shows it, also for others
    const { revert } = await ( await save( path, null as never, ana, 'hero.photo' )).json()
    expect(( await remove( path, boris )).status ).toBe( 409 )
    expect(( await find( path, ana )).status ).toBe( 200 )
    const undone = await ( await send( 'POST', 'undo', { key: revert }, ana )).json()
    expect(( await remove( path, boris )).status ).toBe( 200 )
    expect(( await find( path, ana )).status ).toBe( 404 )
    expect(( await remove( path )).status ).toBe( 409 )
    // Making the change again would show a picture that is gone
    expect(( await send( 'POST', 'undo', { key: undone.revert }, ana )).status ).toBe( 409 )
    expect( await getText( '/', ana )).not.toContain( path )
  })
  it( 'come from the gallery only', async () => {
    const { path } = await upload( await createPicture( '#123456' ).png().toBuffer())
    for ( const other of [ 'https://evil.example/pixel.png', path.replace( /[0-9a-f]{4}-/, '0000-' ), `/other${path}`, 'javascript:alert(1)' ])
      expect(( await save( other, null as never, ana, 'hero.photo' )).status, other ).toBe( 422 )
    expect(( await save( '/loaf.svg', null as never, ana, 'hero.photo' )).status ).toBe( 200 )
    expect(( await send( 'DELETE', 'draft', { id: 'home/home.yml', collection: 'home', field: 'hero.photo' }, ana )).status ).toBeLessThan( 300 )
  })
})

describe( 'files', () => {
  const find = ( path: string, cookie = '' ) => fetch( server.url + path, { headers: { cookie } })
  const send = async ( data: string, cookie = ana, origin = server.url ) => {
    const response = await fetch( `${server.url}/api/_alchemy/file?name=${encodeURIComponent( 'Price list.pdf' )}`, { method: 'POST', body: data, headers: { cookie, origin } })
    return { status: response.status, path: ( await response.json()).path as string }
  }
  it( 'can only be uploaded by editors, on this site', async () => {
    expect(( await send( '%PDF-1.7', '' )).status ).toBe( 401 )
    expect(( await send( '%PDF-1.7', ana, 'https://evil.example' )).status ).toBe( 403 )
    expect(( await send( '<script>alert(1)</script>' )).status ).toBe( 415 )
    expect(( await send( '' )).status ).toBe( 411 )
    expect(( await send( 'x'.repeat( 21 * 1024 * 1024 ))).status ).toBe( 413 )
  })
  it( 'stay with the editors until they are published', async () => {
    const { path } = await send( '%PDF-1.7 prices' )
    expect( path ).toMatch( /^\/files\/[0-9a-f]{16}\/price-list\.pdf$/ )
    const own = await find( path, boris )
    expect( Object.fromEntries( own.headers )).toMatchObject({ 'content-type': 'application/pdf', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' })
    expect( await own.text()).toBe( '%PDF-1.7 prices' )
    expect(( await find( path )).status ).toBe( 404 )
    // Not a picture, so the gallery doesn't have it
    expect( await ( await find( '/api/_alchemy/images', ana )).text()).not.toContain( path )
    expect(( await save( path, null as never, ana, 'hero.photo' )).status ).toBe( 422 )
    for ( const other of [ 'https://evil.example/a.pdf', `/other${path}`, path.replace( 'price', 'other' ), '/loaf.svg', 'javascript:alert(1)' ])
      expect(( await save( other, null as never, ana, 'prices' )).status, other ).toBe( 422 )
    const { revert } = await ( await save( path, null as never, ana, 'prices' )).json()
    expect( await getText( '/', ana )).toContain( `href="${path}"` )
    expect( await getText( '/' )).not.toContain( path )
    expect(( await sendUndo( revert )).status ).toBe( 200 )
    expect( await getText( '/', ana )).not.toContain( path )
  })
  it( 'are listed with their places, and deleted when nothing leads to them', async () => {
    const { path } = await send( '%PDF-1.7 listed' )
    const list     = async () => ( await ( await find( '/api/_alchemy/files', ana )).json() as { path: string }[] ).find( file => file.path === path )
    const remove   = ( cookie: string, origin = server.url ) => fetch( `${server.url}/api/_alchemy/file`, { method: 'DELETE', body: JSON.stringify({ path }), headers: { cookie, origin, 'content-type': 'application/json' } })
    expect(( await find( '/api/_alchemy/files' )).status ).toBe( 401 )
    expect( await list()).toEqual({ path, uses: [], isDraft: true, canDelete: true })
    const { revert } = await ( await save( path, null as never, ana, 'noticeLink' )).json()
    expect( await list()).toMatchObject({ uses: [{ name: 'home' }], canDelete: false })
    await sendUndo( revert )
    expect(( await remove( '' )).status ).toBe( 401 )
    expect(( await remove( ana, 'https://evil.example' )).status ).toBe( 403 )
    expect(( await remove( ana )).status ).toBe( 200 )
    expect([ await list(), ( await find( path, ana )).status ]).toEqual([ undefined, 404 ])
  })
})

it( 'leaves the code that writes files out of production', async () => {
  const files = await readdir( `${site.folder}/.output/server/chunks`, { recursive: true })
  for ( const file of files.filter( name => name.endsWith( '.mjs' )))
    expect( await readFile( `${site.folder}/.output/server/chunks/${file}`, 'utf8' )).not.toContain( 'This value is linked to other content' )
})

it( 'leaves out what is only for developing', async () => {
  expect(( await fetch( `${server.url}/api/_alchemy/site-check`, { headers: { cookie: ana } })).status ).toBe( 404 )
  expect(( await send( 'POST', 'local-login', {}, ana )).status ).toBe( 404 )
  const names = ( await readdir( `${site.folder}/.output`, { recursive: true })).filter( name => /\.(m?js)$/.test( name ) && !name.includes( 'node_modules' ))
  const files = await Promise.all( names.map( name => readFile( `${site.folder}/.output/${name}`, 'utf8' )))
  expect( files.some( text => text.includes( 'Sign out' ))).toBe( true )
  expect( files.filter( text => /Copy command|_alchemy\/site-check/.test( text ))).toEqual([])
})

describe( 'assistants', () => {
  it( 'have nothing to connect to, unless the project wants them', async () => {
    for ( const path of [ '/alchemy/assistant', '/alchemy/allow', '/.well-known/oauth-authorization-server/alchemy', '/api/_alchemy/connections' ])
      expect( await getText( path )).not.toMatch( /issuer|resource_metadata|unauthorized|"address"/ )
    expect(( await send( 'POST', 'assistant-token', {})).ok ).toBe( false )
    const { hasAssistants } = await ( await fetch( `${server.url}/api/_alchemy/fields`, { headers: { cookie: ana } })).json() as { hasAssistants: boolean }
    expect( hasAssistants ).toBe( false )
  })
})
