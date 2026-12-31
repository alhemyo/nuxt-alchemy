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

async function connect( url: string, cookie: string, values = {}) {
  const back = new URL(( await decide( url, cookie, 'allow', values )).headers.get( 'location' )!)
  expect( Object.fromEntries( back.searchParams )).toEqual({ code: expect.any( String ), state: 'st', iss: `${url}/alchemy` })
  const response = await getTokens( url, { grant_type: 'authorization_code', code: back.searchParams.get( 'code' )!, code_verifier: VERIFIER, redirect_uri: RETURN })
  expect( response.headers.get( 'cache-control' )).toBe( 'no-store' )
  return await response.json() as { scope: string, access_token: string, refresh_token: string }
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
    expect( server ).toMatchObject({ issuer: `${url}/alchemy`, authorization_endpoint: `${url}/alchemy/allow`, token_endpoint: `${url}/api/_alchemy/assistant-token`, code_challenge_methods_supported: [ 'S256' ], client_id_metadata_document_supported: true, token_endpoint_auth_methods_supported: [ 'none' ], authorization_response_iss_parameter_supported: true, revocation_endpoint: `${url}/api/_alchemy/assistant-end`, scopes_supported: [ 'content:read', 'content:draft', 'offline_access' ] })
    expect( resource.scopes_supported ).toEqual([ 'content:read', 'content:draft' ])
  })
  it( 'sees the drafts, which visitors never do', async () => {
    const saved = await fetch( `${url}/api/_alchemy/field`, { method: 'PATCH', body: JSON.stringify({ id: 'home/home.yml', collection: 'home', field: 'hero.title', value: 'Secret draft', previous: 'Bread worth getting up for' }), headers: { 'cookie': ana, 'origin': url, 'content-type': 'application/json' } })
    expect( saved.status ).toBe( 200 )
    const { value } = await call( url, token, 'read_content', { id: 'home/home.yml', collection: 'home' })
    expect( value.fields.find(( item: { field: string }) => item.field === 'hero.title' )).toEqual({ field: 'hero.title', kind: 'text', label: expect.any( String ), value: 'Secret draft', version: expect.stringMatching( /^[0-9a-f]{16}$/ ) })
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
    expect( all.map( item => item.text ).join()).not.toMatch( /ana@|example\.com"|editorE|editorN|\$alchemy|\/Users/i )
    for ( const values of [ { id: '../../.env', collection: 'home' }, { id: 'home/home.yml', collection: '__proto__' }, {}, { id: [ 'home/home.yml' ], collection: 'home' } ])
      expect( await call( url, token, 'read_content', values )).toMatchObject({ isError: true, text: expect.stringContaining( 'no such content' ) })
    expect( await call( url, token, 'find_words', { words: 'a' })).toMatchObject({ isError: true })
  })
  it( 'can do nothing with its token but talk to its own address', async () => {
    const headers = { 'authorization': `Bearer ${token}`, 'origin': url, 'content-type': 'application/json' }
    const paths   = [ [ 'PATCH', 'field' ], [ 'PATCH', 'text' ], [ 'PATCH', 'list' ], [ 'POST', 'publish' ], [ 'POST', 'undo' ], [ 'DELETE', 'draft' ], [ 'DELETE', 'drafts' ], [ 'POST', 'send' ], [ 'POST', 'restore' ], [ 'POST', 'page' ], [ 'DELETE', 'page' ], [ 'POST', 'preview-link' ], [ 'DELETE', 'connections' ], [ 'GET', 'drafts' ], [ 'GET', 'connections' ] ]
    for ( const [ method, path ] of paths ) {
      const response = await fetch( `${url}/api/_alchemy/${path}`, { method, headers, body: method === 'GET' ? undefined : '{}' })
      expect([ path, response.status ]).toEqual([ path, 401 ])
    }
    const { result } = await ( await send( url, token, 'tools/list' )).json() as { result: { tools: { name: string, annotations: { readOnlyHint: boolean } }[] } }
    expect( result.tools.map( tool => tool.name )).toEqual([ 'list_content', 'read_content', 'find_words', 'list_tasks', 'change_content' ])
    expect( result.tools.filter( tool => !tool.annotations.readOnlyHint ).map( tool => tool.name )).toEqual([ 'change_content' ])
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
    expect( last ).toEqual({ id: other.access_token.split( '.' )[0], name: 'Helper <b>', host: 'assistant.example', usedAt: expect.any( Number ), canChange: true })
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

interface Read { id: string, collection: string, text: string, textVersion: string, isTextTranslated?: boolean, fields: { field: string, value: unknown, version: string, kind: string, isTranslated?: boolean }[] }
interface Listed { id: string, value: unknown, base: unknown, field: string, updatedAt: number, collection: string, editorName: string, assistantName?: string, isOwn: boolean }

describe.each([ 'database', 'github' ])( 'what an assistant changes, with drafts in: %s', name => {
  let ana: string
  let boris: string
  let url: string
  let token: string
  beforeAll( async () => {
    url   = servers[name]!.url
    ana   = ( await signIn( url, 'ana@example.com' )).cookie
    boris = ( await signIn( url, 'boris@example.com' )).cookie
    token = ( await connect( url, ana )).access_token
    for ( const draft of await list( ana ))
      await ask( ana, 'DELETE', 'draft', draft )
  })
  const HOME   = { id: 'home/home.yml', collection: 'home' }
  const ask    = ( cookie: string, method: string, path: string, body: unknown, origin = url ) => fetch( `${url}/api/_alchemy/${path}`, { method, body: JSON.stringify( body ), headers: { cookie, origin, 'content-type': 'application/json' } })
  const list   = async ( cookie: string ) => await ( await fetch( `${url}/api/_alchemy/drafts`, { headers: { cookie } })).json() as Listed[]
  const read   = async ( place: { id: string, collection: string }) => ( await call( url, token, 'read_content', place )).value as Read
  const change = async ( ...changes: object[] ) => ( await call( url, token, 'change_content', { changes })).value as { saved: { field: string, version?: string }[], problems: { field: string, message: string }[] }
  const find   = async ( kind: string, language: string ) => ( await call( url, token, 'list_content' )).value.items.find(( item: { name: string, language: string }) => item.name === kind && item.language === language ) as { id: string, collection: string }
  /** Changes one field, in the way an assistant would. */
  const write  = async ( field: string, value: unknown, place = HOME ) => {
    const { fields } = await read( place )
    return change({ ...place, field, value, version: fields.find( item => item.field === field )!.version })
  }
  const clear  = async () => {
    for ( const draft of await list( ana ))
      expect(( await ask( ana, 'DELETE', 'draft', draft )).status ).toBe( 200 )
    // Those of people can have been under it
    for ( let count = 0; count < 3; count++ ) {
      for ( const draft of await list( ana ))
        await ask( ana, 'DELETE', 'draft', draft )
    }
    expect( await list( ana )).toEqual([])
  }

  it( 'becomes drafts with its name on them, and nothing that visitors see', async () => {
    const { fields } = await read( HOME )
    const get        = ( field: string ) => ({ ...HOME, field, version: fields.find( item => item.field === field )!.version })
    const result     = await change({ ...get( 'hero.title' ), value: '  Fresh   bread ' }, { ...get( 'faq.item-1.answer' ), value: 'Soon.' }, { ...get( 'faq.item-2.answer' ), value: 'Online.' }, { ...get( 'hero.lead' ), value: 'A new lead.' })
    expect( result ).toMatchObject({ problems: [], saved: [ { field: 'hero.title' }, { field: 'faq.item-1.answer' }, { field: 'faq.item-2.answer' }, { field: 'hero.lead' } ] })
    const drafts = await list( ana )
    expect( drafts.map( item => item.field ).sort()).toEqual([ 'faq', 'hero.lead', 'hero.title' ])
    expect( drafts.every( item => item.isOwn && item.assistantName === 'Helper <b>' )).toBe( true )
    expect( drafts.find( item => item.field === 'hero.title' )).toMatchObject({ value: 'Fresh bread', base: 'Bread worth getting up for' })
    expect( JSON.stringify( drafts )).not.toContain( '@example.com' )
    expect(( await list( boris )).every( item => !item.isOwn && item.assistantName )).toBe( true )
    expect( await ( await fetch( url )).text()).not.toMatch( /Fresh bread|A new lead/ )
    // The answer says what is there now, so it can go on without reading again
    expect(( await change({ ...HOME, field: 'hero.title', value: 'Better bread', version: result.saved[0]!.version })).problems ).toEqual([])
    await clear()
  })
  it( 'is refused when it did not see the newest version', async () => {
    const { version } = ( await read( HOME )).fields.find( item => item.field === 'hero.title' )!
    await ask( boris, 'PATCH', 'field', { ...HOME, field: 'hero.title', value: 'By Boris', previous: 'Bread worth getting up for' })
    const { saved, problems } = await change({ ...HOME, version, field: 'hero.title', value: 'By a machine' })
    expect([ saved, problems.length ]).toEqual([ [], 1 ])
    expect( problems[0]!.message ).toContain( 'Read it again' )
    expect(( await list( ana ))).toMatchObject([{ value: 'By Boris', editorName: 'boris' }])
    await clear()
  })
  it( 'never takes away what a person wrote', async () => {
    await ask( boris, 'PATCH', 'field', { ...HOME, field: 'hero.title', value: 'By Boris', previous: 'Bread worth getting up for' })
    expect(( await write( 'hero.title', 'Once' )).problems ).toEqual([])
    expect(( await write( 'hero.title', 'Twice' )).problems ).toEqual([])
    // Then nothing of Boris would be left to see
    expect(( await write( 'hero.title', 'Bread worth getting up for' )).problems ).toMatchObject([{ message: expect.stringContaining( 'Someone wrote something here' ) }])
    const [ draft ] = await list( ana )
    expect( draft ).toMatchObject({ value: 'Twice', isOwn: true, assistantName: 'Helper <b>', base: 'Bread worth getting up for', replaced: { name: 'boris', isOwn: false } })
    expect(( await ask( ana, 'DELETE', 'drafts', { drafts: [ draft ] })).status ).toBe( 200 )
    const [ back, ...others ] = await list( ana )
    expect([ back!.value, back!.editorName, back!.isOwn, back!.assistantName, others.length ]).toEqual([ 'By Boris', 'boris', false, undefined, 0 ])
    // Going back to it by itself is the same
    await write( 'hero.title', 'Once more' )
    await write( 'hero.title', 'By Boris' )
    expect( await list( boris )).toMatchObject([{ value: 'By Boris', isOwn: true }])
    expect(( await list( boris ))[0]).not.toHaveProperty( 'assistantName' )
    await clear()
  })
  it( 'becomes the work of a person who changes it further', async () => {
    await write( 'hero.title', 'By a machine' )
    await ask( boris, 'PATCH', 'field', { ...HOME, field: 'hero.title', value: 'Better words', previous: 'By a machine' })
    const drafts = await list( boris )
    expect( drafts ).toMatchObject([{ value: 'Better words', isOwn: true, base: 'Bread worth getting up for' }])
    expect( drafts[0]).not.toHaveProperty( 'assistantName' )
    await clear()
  })
  it( 'does not lose what a person wrote when another one goes on, and stays its own after an undo', async () => {
    await ask( boris, 'PATCH', 'field', { ...HOME, field: 'hero.title', value: 'By Boris', previous: 'Bread worth getting up for' })
    await write( 'hero.title', 'By a machine' )
    const { revert } = await ( await ask( ana, 'PATCH', 'field', { ...HOME, field: 'hero.title', value: 'By the machine', previous: 'By a machine' })).json() as { revert: string }
    expect(( await list( ana ))[0]).toMatchObject({ value: 'By the machine', isOwn: true, replaced: { name: 'boris', isOwn: false } })
    expect(( await list( ana ))[0]).not.toHaveProperty( 'assistantName' )
    expect(( await ask( ana, 'POST', 'undo', { key: revert })).status ).toBe( 200 )
    expect(( await list( boris ))[0]).toMatchObject({ value: 'By a machine', isOwn: false, assistantName: 'Helper <b>', replaced: { name: 'boris', isOwn: true } })
    // In turns: Boris, the assistant, Ana, and the assistant again
    await ask( ana, 'PATCH', 'field', { ...HOME, field: 'hero.title', value: 'By Ana', previous: 'By a machine' })
    await write( 'hero.title', 'Again' )
    for ( const expected of [ 'By Ana', 'By Boris' ]) {
      await ask( ana, 'DELETE', 'draft', ( await list( ana ))[0])
      expect( await list( ana )).toMatchObject([{ value: expected }])
    }
    await clear()
  })
  it( 'is undone all at once, without what a person did meanwhile', async () => {
    await write( 'hero.title', 'One' )
    await write( 'hero.lead', 'Two' )
    await write( 'visit.title', 'Three' )
    await ask( ana, 'PATCH', 'field', { ...HOME, field: 'visit.hours', value: 'By Ana', previous: 'Tuesday to Sunday' })
    const seen = await list( ana )
    await write( 'visit.title', 'Newer than the list' )
    expect(( await ask( ana, 'DELETE', 'drafts', { drafts: seen }, 'https://evil.example' )).status ).toBe( 403 )
    expect(( await ask( '', 'DELETE', 'drafts', { drafts: seen })).status ).toBe( 401 )
    expect(( await ask( ana, 'DELETE', 'drafts', { drafts: [ {} ] })).status ).toBe( 400 )
    expect(( await ask( ana, 'DELETE', 'drafts', { drafts: seen })).status ).toBe( 200 )
    expect(( await list( ana )).map( item => item.value ).sort()).toEqual([ 'By Ana', 'Newer than the list' ])
    await clear()
  })
  it( 'can be a translation, in fields and in texts', async () => {
    const home = await find( 'home', 'mk' )
    expect(( await write( 'hero.lead', 'Три состојки.', home )).problems ).toEqual([])
    expect(( await write( 'faq.item-2.question', 'Нарачка?', home )).problems ).toEqual([])
    const { fields } = await read( home )
    expect( fields.find( item => item.field === 'hero.lead' )).toMatchObject({ value: 'Три состојки.' })
    expect( fields.find( item => item.field === 'hero.lead' )).not.toHaveProperty( 'isTranslated' )
    expect( fields.find( item => item.field === 'faq.item-2.answer' )).toMatchObject({ value: 'By phone.', isTranslated: false })
    const story = await find( 'story', 'mk' )
    const { text, textVersion, isTextTranslated } = await read( story )
    expect( isTextTranslated ).toBe( false )
    const value = text.replace( '## How we work', '## Како работиме' ).replace( 'Come by any morning.', 'Наминете **наутро**.' )
    expect( await change({ ...story, field: 'body', value, version: textVersion })).toMatchObject({ problems: [], saved: [{ field: 'body', version: expect.any( String ) }] })
    const after = await read( story )
    expect( after.text ).toContain( '## Како работиме' )
    expect( after.text ).toContain( 'icon="star"' )
    expect( after ).not.toHaveProperty( 'isTextTranslated' )
    await clear()
  })
  it( 'keeps a text as it was, except for the words that changed', async () => {
    const story = await find( 'story', 'en' )
    const { text, textVersion } = await read( story )
    await change({ ...story, field: 'body', version: textVersion, value: text.replace( 'Nothing gets hurried.', 'Nobody hurries.' ) })
    expect(( await read( story )).text ).toBe( text.replace( 'Nothing gets hurried.', 'Nobody hurries.' ))
    await clear()
  })
  it( 'can not bring in anything that runs, or that a developer has to write', async () => {
    const story = await find( 'story', 'en' )
    const { text, textVersion } = await read( story )
    const bad = [ '<script>alert( 1 )</script>', '<img src=x onerror=alert(1)>', '[Click](javascript:alert(1))', '::callout\nNew\n::', '![Spy](https://evil.example/pixel.png)', ':icon{name="x"}', 'Text with <b onclick="x()">HTML</b>', '{{ $env.SECRET }}' ]
    for ( const part of bad ) {
      const { saved, problems } = await change({ ...story, field: 'body', version: textVersion, value: `${text}\n${part}\n` })
      expect([ part, saved, problems.length ]).toEqual([ part, [], 1 ])
    }
    // Nor take away or change what is there
    for ( const value of [ text.replace( /::callout[\s\S]*?\n::\n/, '' ), text.replace( 'icon="star"', 'icon="x"' ), text.replace( '|  7:00 |', '|  8:00 |' ) ])
      expect(( await change({ ...story, field: 'body', version: textVersion, value })).problems ).toHaveLength( 1 )
    expect( await list( ana )).toEqual([])
  })
  it( 'has to fit the field, one by one', async () => {
    const site       = await find( 'site', 'en' ) ?? { id: 'site/site.yml', collection: 'site' }
    const { fields } = await read( site )
    const get        = ( field: string, value: unknown ) => ({ ...site, field, value, version: fields.find( item => item.field === field )?.version ?? 'none' })
    const { saved, problems } = await change( get( 'seats', 20 ), get( 'seats', 'many' ), get( 'season', 'nonsense' ), get( 'courseStart', 'tomorrow' ), get( 'nothing', 'x' ), get( '__proto__.x', 'x' ), get( 'coursePrice', null ), null as never, { id: 1 }, { ...get( 'season', 'spring' ), value: { a: 1 } })
    expect( saved.map( item => item.field )).toEqual([ 'seats' ])
    expect( problems ).toHaveLength( 9 )
    expect( problems.map( item => item.message ).join()).not.toContain( 'didn\'t work' )
    await clear()
  })
  it( 'never touches pictures, pages and lists', async () => {
    const { fields } = await read( HOME )
    for ( const { field, version } of fields.filter( item => [ 'image', 'file', 'list' ].includes( item.kind )))
      expect(( await change({ ...HOME, field, version, value: '/images/x.webp' })).problems ).toMatchObject([{ message: expect.stringContaining( 'up to the editors' ) }])
    for ( const field of [ '$page', '$image', 'path', 'id', 'faq', 'faq.item-9.question' ])
      expect(( await change({ ...HOME, field, version: '', value: 'x' })).problems ).toHaveLength( 1 )
    expect( await list( ana )).toEqual([])
  })
  it( 'needs an editor who allowed it', async () => {
    const reader = await connect( url, ana, { scope: 'content:read' })
    expect( reader.scope ).toBe( 'content:read' )
    expect(( await call( url, reader.access_token, 'list_content' )).isError ).toBe( false )
    const refused = await send( url, reader.access_token, 'tools/call', { name: 'change_content', arguments: { changes: [] } })
    expect( refused.status ).toBe( 403 )
    expect( refused.headers.get( 'www-authenticate' )).toMatch( /error="insufficient_scope".*scope="content:read content:draft"/ )
    expect(( await connect( url, ana, { scope: 'content:read content:draft offline_access' })).scope ).toBe( 'content:read content:draft' )
  })
  it( 'has a limit for each call', async () => {
    const { isError, text } = await call( url, token, 'change_content', { changes: Array.from({ length: 51 }, () => ({})) })
    expect([ isError, text ]).toEqual([ true, 'Send 1 to 50 changes at once.' ])
    expect(( await call( url, token, 'change_content', { changes: 'all' })).isError ).toBe( true )
    expect(( await send( url, token, 'tools/call', { name: 'change_content', arguments: { changes: [ { value: 'x'.repeat( 2_000_000 ) } ] } })).status ).toBe( 413 )
  })
  it( 'stops reading what is too long, also without saying how long it is', async () => {
    let sent = 0
    const body = () => new ReadableStream({ async pull( control ) {
      sent += 1
      await new Promise( done => setTimeout( done, 1 ))
      return sent > 2000 ? control.close() : control.enqueue( new Uint8Array( 100_000 ).fill( 97 ))
    } })
    for ( const [ path, headers ] of [ [ 'api/_alchemy/assistant-token', { 'content-type': 'application/x-www-form-urlencoded' } ], [ 'alchemy/assistant', { 'content-type': 'application/json', 'authorization': `Bearer ${token}` } ] ] as [ string, Record<string, string> ][] ) {
      sent = 0
      const status = await fetch( `${url}/${path}`, { method: 'POST', headers, body: body(), duplex: 'half' } as RequestInit ).then( response => response.status, () => 0 )
      expect( status === 0 || status >= 400 ).toBe( true )
      expect( sent ).toBeLessThan( 1000 )
    }
    expect(( await send( url, token, 'ping' )).status ).toBe( 200 )
  })
  it( 'stops when the assistant says goodbye', async () => {
    const { access_token, refresh_token } = await connect( url, ana )
    const end = ( values: Record<string, string> ) => fetch( `${url}/api/_alchemy/assistant-end`, { method: 'POST', body: new URLSearchParams( values ) })
    expect(( await end({ token: refresh_token, client_id: 'https://liar.example/client.json' })).status ).toBe( 200 )
    expect(( await end({ token: `${refresh_token}x`, client_id: CLIENT })).status ).toBe( 200 )
    expect(( await send( url, access_token, 'ping' )).status ).toBe( 200 )
    expect(( await end({ token: refresh_token, client_id: CLIENT })).status ).toBe( 200 )
    expect(( await send( url, access_token, 'ping' )).status ).toBe( 401 )
  })
  it( 'is published by an editor, like any other draft', async () => {
    await write( 'hero.title', 'From the assistant' )
    const [ draft ] = await list( ana )
    const publish   = ( cookie: string ) => ask( cookie, 'POST', 'publish', { message: 'New title', drafts: [{ id: draft!.id, field: draft!.field, collection: draft!.collection, updatedAt: draft!.updatedAt }] })
    if ( name === 'github' ) {
      expect(( await publish( ana )).status ).toBe( 200 )
      expect( await list( ana )).toEqual([])
      expect(( await read( HOME )).fields.find( item => item.field === 'hero.title' )!.value ).toBe( 'From the assistant' )
    }
    else await clear()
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
    expect( page ).toContain( 'as drafts' )
    expect( page ).toContain( 'It can\'t publish anything, or delete pages' )
    const reading = await ( await open( url, ana, { scope: 'content:read' })).text()
    expect( reading ).toContain( 'It can\'t change or publish anything' )
    expect( reading ).not.toContain( 'as drafts' )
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
    // Only after pressing something, or a link to the site could lead anywhere
    const getError = async ( values: object ) => {
      const response = await open( url, ana, values )
      expect([ response.status, response.headers.get( 'location' ) ]).toEqual([ 400, null ])
      expect( await response.text()).toContain( 'Go back to assistant.example' )
      return new URL(( await decide( url, ana, 'allow', values )).headers.get( 'location' )!).searchParams.get( 'error' )
    }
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
    expect( refused.searchParams.get( 'iss' )).toBe( `${url}/alchemy` )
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
