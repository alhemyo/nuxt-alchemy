import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { getStore } from '../../src/runtime/server/utils/store'
import { createHash } from 'node:crypto'
import { getDatabase } from '../../src/runtime/server/utils/database'
import { rmSync, mkdtempSync } from 'node:fs'
import { it, vi, expect, afterAll, describe, afterEach, beforeEach } from 'vitest'
import { addChanges } from '../../src/runtime/server/utils/bundles'
import { renewTokens, exchangeCode, endConnection, findConnection, listConnections, startConnection } from '../../src/runtime/server/utils/connections'

import type { H3Event } from 'h3'

const settings = vi.hoisted(() => ({ siteUrl: 'https://acme.example', editors: 'ana@example.com, boris@example.com', loginPath: '/alchemy', assistants: true, database: '' }))
const folder   = mkdtempSync( join( tmpdir(), 'alchemy-' ))

settings.database = join( folder, 'alchemy.sqlite' )

vi.mock( '#imports', () => ({ useRuntimeConfig: () => ({ alchemy: settings }) }))

const ANA      = { name: 'Ana', email: 'ana@example.com' }
const CLIENT   = { id: 'https://assistant.example/client.json', name: 'Helper', redirectUris: [] }
const RESOURCE = 'https://acme.example/alchemy/assistant'
const RETURN   = 'https://assistant.example/callback'
const VERIFIER = 'a-long-secret-that-only-the-assistant-knows'
const challenge = createHash( 'sha256' ).update( VERIFIER ).digest( 'base64url' )

const getEvent = ( token = '' ) => ({ node: { req: { headers: { authorization: `Bearer ${token}` } } }, headers: new Headers({ authorization: `Bearer ${token}` }) }) as unknown as H3Event
const start    = () => startConnection( ANA, CLIENT, { challenge, resource: RESOURCE, redirectUri: RETURN })
const exchange = ( code: string, values = {}) => exchangeCode( getEvent(), { code, clientId: CLIENT.id, verifier: VERIFIER, redirectUri: RETURN, ...values })
const renew    = ( token: string, values = {}) => renewTokens( getEvent(), { token, clientId: CLIENT.id, ...values })
const connect  = async () => ( await exchange( await start()))!

beforeEach(() => {
  vi.useFakeTimers({ toFake: [ 'Date' ] })
  getDatabase().exec( 'DELETE FROM connections' )
  Object.assign( settings, { editors: 'ana@example.com, boris@example.com', siteUrl: 'https://acme.example' })
})

afterEach(() => { vi.useRealTimers() })

afterAll(() => {
  getDatabase().close()
  rmSync( folder, { recursive: true })
})

describe( 'connecting an assistant', () => {
  it( 'gives tokens for a code, once', async () => {
    const code = await start()
    expect( listConnections( ANA )).toEqual([])
    const tokens = await exchange( code )
    expect( tokens ).toMatchObject({ token_type: 'Bearer', expires_in: 3600, scope: 'content:read' })
    expect( await exchange( code )).toBeUndefined()
    expect( await findConnection( getEvent( tokens!.access_token ))).toMatchObject({ editorEmail: ANA.email })
    expect( listConnections( ANA )).toEqual([{ id: expect.any( String ), host: 'assistant.example', name: 'Helper', usedAt: Date.now() }])
  })
  it( 'refuses a code that belongs to someone else, or that is old', async () => {
    const code = await start()
    for ( const values of [ { verifier: 'guess' }, { verifier: '' }, { clientId: 'https://evil.example/a' }, { redirectUri: 'https://evil.example/' }, { resource: 'https://other.example/alchemy/assistant' }, { code: `${code}x` }, { code: code.split( '.' )[0]! }, { code: '' } ])
      expect( await exchange( code, values )).toBeUndefined()
    vi.setSystemTime( Date.now() + 121_000 )
    expect( await exchange( code )).toBeUndefined()
  })
  it( 'keeps nothing that someone could connect with', async () => {
    const code   = await start()
    const before = JSON.stringify( getStore().connections.list( ANA.email ))
    const tokens = ( await exchange( code ))!
    const stored = before + JSON.stringify( getStore().connections.list( ANA.email ))
    for ( const token of [ code, tokens.access_token, tokens.refresh_token ])
      expect( stored ).not.toContain( token.split( '.' )[1] )
  })
  it( 'makes room for a new one when there are many', async () => {
    const first = await connect()
    for ( let count = 0; count < 10; count++ ) {
      vi.setSystemTime( Date.now() + 1000 )
      await connect()
    }
    expect( listConnections( ANA )).toHaveLength( 10 )
    expect( await findConnection( getEvent( first.access_token ))).toBeUndefined()
  })
})

describe( 'a connection', () => {
  it( 'gets new tokens, and the last ones still work for a moment', async () => {
    const first  = await connect()
    const second = ( await renew( first.refresh_token ))!
    expect( second.refresh_token ).not.toBe( first.refresh_token )
    expect( await findConnection( getEvent( first.access_token ))).toBeDefined()
    // The answer got lost, so the assistant asks again
    const third = ( await renew( first.refresh_token ))!
    expect( await findConnection( getEvent( third.access_token ))).toBeDefined()
    expect( await renew( third.refresh_token )).toBeDefined()
  })
  it( 'ends when a token is used that was replaced long ago', async () => {
    const first  = await connect()
    const second = ( await renew( first.refresh_token ))!
    vi.setSystemTime( Date.now() + 61_000 )
    expect( await renew( first.refresh_token )).toBeUndefined()
    expect( await findConnection( getEvent( second.access_token ))).toBeUndefined()
    expect( await renew( second.refresh_token )).toBeUndefined()
  })
  it( 'does not end because of a wrong guess', async () => {
    const tokens = await connect()
    const id     = tokens.refresh_token.split( '.' )[0]
    expect( await renew( `${id}.guess` )).toBeUndefined()
    expect( await renew( tokens.refresh_token, { clientId: 'https://evil.example/a' })).toBeUndefined()
    expect( await renew( tokens.access_token )).toBeUndefined()
    expect( await findConnection( getEvent( tokens.refresh_token ))).toBeUndefined()
    expect( await findConnection( getEvent( tokens.access_token ))).toBeDefined()
  })
  it( 'needs a new token after an hour, and ends after 90 days without use', async () => {
    const tokens = await connect()
    vi.setSystemTime( Date.now() + 3_601_000 )
    expect( await findConnection( getEvent( tokens.access_token ))).toBeUndefined()
    vi.setSystemTime( Date.now() + 90 * 86_400_000 )
    expect( listConnections( ANA )).toEqual([])
    expect( await renew( tokens.refresh_token )).toBeUndefined()
  })
  it( 'ends at once with the access of the editor', async () => {
    const tokens = await connect()
    settings.editors = 'boris@example.com'
    expect( await findConnection( getEvent( tokens.access_token ))).toBeUndefined()
    expect( await renew( tokens.refresh_token )).toBeUndefined()
  })
  it( 'is good for one site only', async () => {
    const tokens = await connect()
    settings.siteUrl = 'https://other.example'
    expect( await findConnection( getEvent( tokens.access_token ))).toBeUndefined()
  })
  it( 'is ended by its own editor only', async () => {
    const tokens = await connect()
    const [ item ] = listConnections( ANA )
    await endConnection({ name: 'Boris', email: 'boris@example.com' }, item!.id )
    expect( await findConnection( getEvent( tokens.access_token ))).toBeDefined()
    await endConnection( ANA, item!.id )
    expect( await findConnection( getEvent( tokens.access_token ))).toBeUndefined()
    expect( await renew( tokens.refresh_token )).toBeUndefined()
  })
  it( 'does not come back when it ended while it got new tokens', () => {
    const key    = JSON.stringify([ 'connections', ANA.email, 'one' ])
    const change = { id: 'a', seen: 5, earlier: [], value: '{}' }
    const own    = { done: [], entries: [{ at: 0, key, upTo: 5 }] }
    expect( addChanges( own, [], new Map([[ key, change ]]), () => undefined ).bundle.entries ).toEqual( own.entries )
    expect( addChanges({ done: [], entries: [] }, [], new Map([[ key, { ...change, seen: 0 } ]]), () => undefined ).bundle.entries ).toMatchObject([{ key, value: '{}' }])
  })
})
