import { startGitHub } from './fake-github'
import { googleSettings, signIn } from './browser'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { it, expect, afterAll, describe, beforeAll } from 'vitest'
import { buildSite, startSite, createSite, readContent } from './site'

const CLIENT    = 'https://assistant.example/client.json'
const RETURN    = 'https://assistant.example/callback'
const VERIFIER  = 'a-long-secret-that-only-the-assistant-knows'
const VERSION   = '2026-07-28'
const challenge = createHash( 'sha256' ).update( VERIFIER ).digest( 'base64url' )

let site: Awaited<ReturnType<typeof createSite>>
let github: Awaited<ReturnType<typeof startGitHub>>
let servers: Record<string, Awaited<ReturnType<typeof startSite>>>

beforeAll( async () => {
  site = await createSite( 'assistants' )
  const config = await readFile( `${site.folder}/nuxt.config.ts`, 'utf8' )
  await writeFile( `${site.folder}/nuxt.config.ts`, config.replace( 'alchemy:           {', 'routeRules: { \'/**\': { swr: 60 } },\n  alchemy: { assistants: true, name: \'Acme & Co\',' ))
  await buildSite( site.folder )
  github  = await startGitHub( await readContent( site.folder ))
  servers = {
    database: await startSite( site.folder, 'production', googleSettings ),
    github:   await startSite( site.folder, 'production', { ...googleSettings, ...github.settings, NUXT_ALCHEMY_GITHUB_FOLDER: 'site', NUXT_ALCHEMY_DRAFTS: undefined } as never )
  }
}, 180_000 )

afterAll( async () => {
  await Promise.all( Object.values( servers ?? {}).map( server => server.stop()))
  await github?.stop()
  await site?.remove()
})

const getQuery = ( url: string, values: Record<string, string> = {}) => new URLSearchParams({ client_id: CLIENT, redirect_uri: RETURN, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 'st', resource: `${url}/alchemy/assistant`, ...values })

const open = ( url: string, cookie: string, values = {}) => fetch( `${url}/alchemy/allow?${getQuery( url, values )}`, { headers: { cookie }, redirect: 'manual' })

const decide = ( url: string, cookie: string, answer: string, values = {}, origin = url ) => fetch( `${url}/alchemy/allow`, { method: 'POST', body: getQuery( url, { answer, ...values }), headers: { cookie, origin }, redirect: 'manual' })

const getTokens = ( url: string, values: Record<string, string> ) => fetch( `${url}/api/_alchemy/assistant-token`, { method: 'POST', body: new URLSearchParams({ client_id: CLIENT, ...values }) })

async function connect( url: string, cookie: string ) {
  const back = new URL(( await decide( url, cookie, 'allow' )).headers.get( 'location' )!)
  expect( Object.fromEntries( back.searchParams )).toEqual({ code: expect.any( String ), state: 'st', iss: `${url}/alchemy` })
  const response = await getTokens( url, { grant_type: 'authorization_code', code: back.searchParams.get( 'code' )!, code_verifier: VERIFIER, redirect_uri: RETURN })
  expect( response.headers.get( 'cache-control' )).toBe( 'no-store' )
  return await response.json() as { access_token: string, refresh_token: string }
}

function send( url: string, token: string, method: string, params: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return fetch( `${url}/alchemy/assistant`, {
    method:  'POST',
    body:    JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': VERSION, 'io.modelcontextprotocol/clientCapabilities': {} } } }),
    headers: { 'authorization': `Bearer ${token}`, 'accept': 'application/json, text/event-stream', 'content-type': 'application/json', 'mcp-method': method, 'mcp-protocol-version': VERSION, ...params.name ? { 'mcp-name': String( params.name ) } : {}, ...headers }
  })
}

async function call( url: string, token: string, name: string, values: object = {}) {
  const { result } = await ( await send( url, token, 'tools/call', { name, arguments: values })).json() as { result: { isError: boolean, content: { text: string }[] } }
  return { isError: result.isError, text: result.content[0]!.text, value: result.isError ? undefined : JSON.parse( result.content[0]!.text ) }
}

describe.each([ 'database', 'github' ])( 'an assistant, with drafts in: %s', name => {
  let ana: string
  let url: string
  let token: string
  beforeAll( async () => {
    url   = servers[name]!.url
    ana   = ( await signIn( url, 'ana@example.com' )).cookie
    token = ( await connect( url, ana )).access_token
  })
  it( 'finds out by itself how to connect', async () => {
    const response = await fetch( `${url}/alchemy/assistant`, { method: 'POST', body: '{}' })
    expect( response.status ).toBe( 401 )
    const [ , address ] = response.headers.get( 'www-authenticate' )!.match( /resource_metadata="([^"]+)"/ )!
    const resource = await ( await fetch( address! )).json()
    expect( resource ).toMatchObject({ resource: `${url}/alchemy/assistant`, authorization_servers: [ `${url}/alchemy` ] })
    const server = await ( await fetch( `${url}/.well-known/oauth-authorization-server/alchemy` )).json()
    expect( server ).toMatchObject({ issuer: `${url}/alchemy`, authorization_endpoint: `${url}/alchemy/allow`, token_endpoint: `${url}/api/_alchemy/assistant-token`, code_challenge_methods_supported: [ 'S256' ], client_id_metadata_document_supported: true })
  })
  it( 'sees the drafts, which visitors never do', async () => {
    const saved = await fetch( `${url}/api/_alchemy/field`, { method: 'PATCH', body: JSON.stringify({ id: 'home/home.yml', collection: 'home', field: 'hero.title', value: 'Secret draft', previous: 'Bread worth getting up for' }), headers: { 'cookie': ana, 'origin': url, 'content-type': 'application/json' } })
    expect( saved.status ).toBe( 200 )
    const { value } = await call( url, token, 'read_content', { id: 'home/home.yml', collection: 'home' })
    expect( value.fields.find(( item: { field: string }) => item.field === 'hero.title' )).toEqual({ field: 'hero.title', kind: 'text', label: expect.any( String ), value: 'Secret draft' })
    for ( let count = 0; count < 2; count++ )
      expect( await ( await fetch( url )).text()).not.toContain( 'Secret draft' )
  })
  it( 'reads pages, translations, words and tasks', async () => {
    const list = ( await call( url, token, 'list_content' )).value
    expect( list.items ).toContainEqual({ id: 'news/news/winter.md', collection: 'news', name: 'news', path: '/news/winter', title: 'Winter hours', language: 'en' })
    expect( list.items ).toContainEqual( expect.objectContaining({ collection: 'site', isSetting: true }))
    const news = list.items.find(( item: { path?: string, language: string }) => item.path === '/news/winter' && item.language === 'mk' )
    expect(( await call( url, token, 'read_content', { id: news.id, collection: news.collection })).value.text ).toContain( 'Отвораме во осум.' )
    const home   = list.items.find(( item: { name: string, language: string }) => item.name === 'home' && item.language === 'mk' )
    const fields = ( await call( url, token, 'read_content', { id: home.id, collection: home.collection })).value.fields as { field: string, isTranslated?: boolean }[]
    expect( fields.find( item => item.field === 'hero.lead' )).toMatchObject({ isTranslated: false })
    expect( fields.find( item => item.field === 'hero.title' )).not.toHaveProperty( 'isTranslated' )
    expect(( await call( url, token, 'find_words', { words: 'COURTYARD' })).value ).toMatchObject({ total: 1, items: [{ places: [{ field: 'body', text: expect.stringContaining( 'courtyard' ) }] }] })
    expect(( await call( url, token, 'list_tasks' )).value.items.length ).toBeGreaterThan( 0 )
  })
  it( 'gets nothing about people, and nothing that is not editable', async () => {
    const all = await Promise.all([ call( url, token, 'list_content' ), call( url, token, 'list_tasks' ), call( url, token, 'read_content', { id: 'home/home.yml', collection: 'home' }) ])
    expect( all.map( item => item.text ).join()).not.toMatch( /ana@|example\.com"|editor|\$alchemy|\/Users/i )
    for ( const values of [ { id: '../../.env', collection: 'home' }, { id: 'home/home.yml', collection: '__proto__' }, {}, { id: [ 'home/home.yml' ], collection: 'home' } ])
      expect( await call( url, token, 'read_content', values )).toMatchObject({ isError: true, text: expect.stringContaining( 'no such content' ) })
    expect( await call( url, token, 'find_words', { words: 'a' })).toMatchObject({ isError: true })
  })
  it( 'can do nothing with its token but read', async () => {
    const headers = { 'authorization': `Bearer ${token}`, 'origin': url, 'content-type': 'application/json' }
    const paths   = [ [ 'PATCH', 'field' ], [ 'PATCH', 'text' ], [ 'PATCH', 'list' ], [ 'POST', 'publish' ], [ 'POST', 'undo' ], [ 'DELETE', 'draft' ], [ 'POST', 'page' ], [ 'DELETE', 'page' ], [ 'POST', 'preview-link' ], [ 'DELETE', 'connections' ], [ 'GET', 'drafts' ], [ 'GET', 'connections' ] ]
    for ( const [ method, path ] of paths ) {
      const response = await fetch( `${url}/api/_alchemy/${path}`, { method, headers, body: method === 'GET' ? undefined : '{}' })
      expect([ path, response.status ]).toEqual([ path, 401 ])
    }
    const { result } = await ( await send( url, token, 'tools/list' )).json() as { result: { tools: { name: string, annotations: object }[] } }
    expect( result.tools.map( tool => tool.name )).toEqual([ 'list_content', 'read_content', 'find_words', 'list_tasks' ])
    expect( result.tools.every( tool => ( tool.annotations as { readOnlyHint: boolean }).readOnlyHint )).toBe( true )
  })
  it( 'is no business of someone with a preview link', async () => {
    const { link } = await ( await fetch( `${url}/api/_alchemy/preview-link`, { method: 'POST', body: '{}', headers: { 'cookie': ana, 'origin': url, 'content-type': 'application/json' } })).json() as { link: { key: string } }
    const guest    = ( await fetch( `${url}/alchemy/preview?key=${link.key}&to=/`, { redirect: 'manual' })).headers.getSetCookie().map( item => item.split( ';' )[0] ).join( '; ' )
    expect( await ( await fetch( `${url}/api/_alchemy/document?collection=home`, { headers: { cookie: guest } })).text()).toContain( 'Secret draft' )
    expect(( await fetch( `${url}/api/_alchemy/connections`, { headers: { cookie: guest } })).status ).toBe( 401 )
    expect(( await open( url, guest )).headers.get( 'location' )).toMatch( /^\/alchemy\?to=/ )
    expect(( await decide( url, guest, 'allow' )).status ).toBe( 401 )
  })
  it( 'is listed for its own editor, and ended there at once', async () => {
    const boris  = ( await signIn( url, 'boris@example.com' )).cookie
    const other  = await connect( url, ana )
    const list   = async ( cookie: string ) => await ( await fetch( `${url}/api/_alchemy/connections`, { headers: { cookie } })).json() as { connections: { id: string, name: string, host: string }[] }
    const [ last ] = ( await list( ana )).connections
    expect( last ).toEqual({ id: other.access_token.split( '.' )[0], name: 'Helper <b>', host: 'assistant.example', usedAt: expect.any( Number ) })
    expect(( await list( boris )).connections ).toEqual([])
    const end = ( cookie: string, origin = url ) => fetch( `${url}/api/_alchemy/connections?id=${last!.id}`, { method: 'DELETE', headers: { cookie, origin } })
    expect(( await end( ana, 'https://evil.example' )).status ).toBe( 403 )
    await end( boris )
    expect(( await send( url, other.access_token, 'ping' )).status ).toBe( 200 )
    expect(( await end( ana )).status ).toBe( 200 )
    const refused = await send( url, other.access_token, 'ping' )
    expect( refused.status ).toBe( 401 )
    expect( refused.headers.get( 'www-authenticate' )).toContain( 'error="invalid_token"' )
    expect(( await getTokens( url, { grant_type: 'refresh_token', refresh_token: other.refresh_token })).status ).toBe( 400 )
    expect(( await send( url, token, 'ping' )).status ).toBe( 200 )
  })
})

describe( 'the page that asks an editor', () => {
  let ana: string
  let url: string
  beforeAll( async () => {
    url = servers.database!.url
    ana = ( await signIn( url, 'ana@example.com' )).cookie
  })
  it( 'comes after signing in, before anything is loaded', async () => {
    const response = await open( url, '', { client_id: 'https://nowhere.example/a' })
    const target   = response.headers.get( 'location' )!
    expect( target ).toMatch( /^\/alchemy\?to=%2Falchemy%2Fallow%3F/ )
    const page = await ( await fetch( url + target )).text()
    expect( page ).toContain( 'Sign in to connect your assistant.' )
    expect( page ).not.toContain( 'Back to the site' )
    expect(( await decide( url, '', 'allow' )).status ).toBe( 401 )
  })
  it( 'says who asks and what for, and can not be put into another page', async () => {
    const response = await open( url, ana )
    const page     = await response.text()
    expect( page ).toContain( 'Connect Helper &#60;b&#62; to Acme &#38; Co?' )
    expect( page ).toContain( 'assistant.example asks for this. You are signed in as' )
    expect( page ).not.toContain( '<b>' )
    expect( response.headers.get( 'cache-control' )).toBe( 'private, no-store' )
    expect( response.headers.get( 'content-security-policy' )).toMatch( /form-action 'self' https:\/\/assistant\.example; frame-ancestors 'none'/ )
    expect( await ( await open( url, ana, { redirect_uri: 'http://localhost:5123/callback' })).text()).toContain( 'A program on your computer asks for this.' )
  })
  it( 'never sends anyone to an address that the assistant did not name', async () => {
    for ( const values of [ { client_id: 'https://liar.example/client.json' }, { client_id: 'http://127.0.0.1/a' }, { redirect_uri: 'https://evil.example/callback' }, { redirect_uri: 'http://localhost:1/other' } ]) {
      const response = await open( url, ana, values )
      expect([ response.status, response.headers.get( 'location' ) ]).toEqual([ 400, null ])
      const sent = await decide( url, ana, 'allow', values )
      expect([ sent.status, sent.headers.get( 'location' ) ]).toEqual([ 400, null ])
    }
  })
  it( 'tells the assistant what is wrong with its question', async () => {
    const getError = async ( values: object ) => new URL(( await open( url, ana, values )).headers.get( 'location' )!).searchParams.get( 'error' )
    expect( await getError({ response_type: 'token' })).toBe( 'unsupported_response_type' )
    expect( await getError({ code_challenge_method: 'plain' })).toBe( 'invalid_request' )
    expect( await getError({ code_challenge: '' })).toBe( 'invalid_request' )
    expect( await getError({ resource: 'https://other.example' })).toBe( 'invalid_target' )
  })
  it( 'only counts when the editor presses the button there', async () => {
    expect(( await decide( url, ana, 'allow', {}, 'https://evil.example' )).status ).toBe( 403 )
    expect(( await decide( url, ana, 'allow', {}, 'null' )).status ).toBe( 403 )
    const refused = new URL(( await decide( url, ana, 'cancel' )).headers.get( 'location' )!)
    expect( refused.searchParams.get( 'error' )).toBe( 'access_denied' )
    expect( refused.searchParams.has( 'code' )).toBe( false )
  })
})

describe( 'what the site and an assistant say to each other', () => {
  let url: string
  let token: string
  beforeAll( async () => {
    url   = servers.database!.url
    token = ( await connect( url, ( await signIn( url, 'ana@example.com' )).cookie )).access_token
  })
  const sendOlder = ( body: unknown, headers: Record<string, string> = {}, method = 'POST' ) => fetch( `${url}/alchemy/assistant`, { method, body: method === 'POST' ? JSON.stringify( body ) : undefined, headers: { 'authorization': `Bearer ${token}`, 'content-type': 'application/json', ...headers } })
  it( 'follows the current standard', async () => {
    const { result } = await ( await send( url, token, 'server/discover' )).json()
    expect( result ).toMatchObject({ resultType: 'complete', supportedVersions: [ VERSION, '2025-11-25', '2025-06-18' ], capabilities: { tools: {} }, _meta: { 'io.modelcontextprotocol/serverInfo': { title: 'Acme & Co' } } })
    const wrong = await send( url, token, 'tools/list', {}, { 'mcp-method': 'tools/call' })
    expect([ wrong.status, ( await wrong.json()).error.code ]).toEqual([ 400, -32020 ])
    const unknown = await send( url, token, 'resources/list' )
    expect([ unknown.status, ( await unknown.json()).error.code ]).toEqual([ 404, -32601 ])
    expect(( await ( await send( url, token, 'tools/call', { name: 'publish' })).json()).error.code ).toBe( -32602 )
  })
  it( 'also understands older assistants', async () => {
    const { result } = await ( await sendOlder({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {} } })).json()
    expect( result ).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'alchemy' }, capabilities: { tools: {} } })
    const noted = await sendOlder({ jsonrpc: '2.0', method: 'notifications/initialized' })
    expect([ noted.status, await noted.text() ]).toEqual([ 202, '' ])
    const list = await ( await sendOlder({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { 'mcp-protocol-version': '2025-06-18' })).json()
    expect( Object.keys( list.result )).toEqual([ 'tools' ])
    const old = await sendOlder({ jsonrpc: '2.0', id: 3, method: 'tools/list' }, { 'mcp-protocol-version': '1999-01-01' })
    expect([ old.status, ( await old.json()).error.code ]).toEqual([ 400, -32022 ])
  })
  it( 'refuses anything else', async () => {
    expect(( await sendOlder( undefined, {}, 'GET' )).status ).toBe( 405 )
    expect(( await sendOlder( undefined, {}, 'DELETE' )).status ).toBe( 405 )
    for ( const body of [ [], null, 'text', { method: 'ping' }, [{ jsonrpc: '2.0', id: 1, method: 'ping' }], { jsonrpc: '2.0', id: {}, method: 'ping' } ])
      expect(( await sendOlder( body )).status ).toBe( 400 )
    expect(( await sendOlder({ jsonrpc: '2.0', id: 1, method: 'ping' }, { origin: 'https://evil.example' })).status ).toBe( 403 )
    expect(( await sendOlder({ jsonrpc: '2.0', id: 1, method: 'ping' }, { origin: 'https://assistant.example' })).status ).toBe( 200 )
    expect(( await fetch( `${url}/alchemy/assistant?access_token=${token}`, { method: 'POST', body: '{}' })).status ).toBe( 401 )
  })
})
