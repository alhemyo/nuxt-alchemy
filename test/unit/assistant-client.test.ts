import { it, expect, describe } from 'vitest'
import { isClientId, readClient, hasRedirectUri } from '../../src/runtime/server/utils/assistant-client'

const ID = 'https://assistant.example/client.json'

const read = ( values: object = {}) => readClient( ID, { client_id: ID, client_name: 'Helper', redirect_uris: [ 'https://assistant.example/callback' ], ...values })

describe( 'the address of an assistant', () => {
  it( 'is on the internet, and written in one way only', () => {
    expect( isClientId( ID )).toBe( true )
    const refused = [ 'http://assistant.example/a', 'https://assistant.example/', 'https://localhost/a', 'https://127.0.0.1/a', 'https://2130706433/a', 'https://0x7f.1/a', 'https://[::1]/a', 'https://assistant.example:8443/a', 'https://a:b@assistant.example/a', 'https://assistant.example/a#b', 'https://assistant.example/x/../a', 'https://ASSISTANT.example/a', 'https://server./a', 'file:///etc/passwd', 'claude', undefined, [ ID ] ]
    expect( refused.filter( isClientId )).toEqual([])
  })
})

describe( 'what an assistant says about itself', () => {
  it( 'has to be about its own address', () => {
    expect( read()).toEqual({ id: ID, name: 'Helper', redirectUris: [ 'https://assistant.example/callback' ] })
    expect( read({ client_id: 'https://other.example/client.json' })).toBeUndefined()
    expect([ undefined, null, 'text', [], {}].map( value => readClient( ID, value ))).toEqual( Array( 5 ).fill( undefined ))
  })
  it( 'has a short name in one line, or that of its address', () => {
    expect( read({ client_name: ' Hel\u202eper\n\n  two ' })?.name ).toBe( 'Hel per two' )
    expect( read({ client_name: 'a'.repeat( 500 ) })?.name ).toHaveLength( 60 )
    expect( read({ client_name: 12 })?.name ).toBe( 'assistant.example' )
  })
  it( 'is enough for ChatGPT, as it described itself in December 2026', () => {
    const id = 'https://chatgpt.com/oauth/client.json'
    const redirectUris = [ 'https://chatgpt.com/connector_platform_oauth_redirect' ]
    expect( isClientId( id )).toBe( true )
    expect( readClient( id, { client_id: id, client_uri: 'https://chatgpt.com/', client_name: 'ChatGPT', redirect_uris: redirectUris, grant_types: [ 'authorization_code', 'refresh_token' ], token_endpoint_auth_method: 'private_key_jwt', token_endpoint_auth_methods_supported: [ 'none', 'private_key_jwt' ] })).toEqual({ id, redirectUris, name: 'ChatGPT' })
  })
  it( 'leads back to safe addresses only', () => {
    expect( read({ redirect_uris: [ 'http://assistant.example/callback', 'javascript:alert(1)', 'data:text/html,x', 'https://assistant.example/a#b', 4 ] })).toBeUndefined()
  })
})

describe( 'where someone is taken back to', () => {
  const client = read({ redirect_uris: [ 'https://assistant.example/callback', 'http://localhost/callback' ] })!
  it( 'is an address that the assistant named', () => {
    expect( hasRedirectUri( client, 'https://assistant.example/callback' )).toBe( true )
    expect([ 'https://assistant.example/callback/', 'https://assistant.example/callback?a=1', 'https://assistant.example:444/callback', 'https://evil.example/callback', undefined, [ 'https://assistant.example/callback' ] ].filter( item => hasRedirectUri( client, item ))).toEqual([])
  })
  it( 'can have any port on a computer', () => {
    expect( hasRedirectUri( client, 'http://localhost:53211/callback' )).toBe( true )
    expect([ 'http://localhost:53211/other', 'http://127.0.0.1:53211/callback', 'https://localhost:53211/callback', 'http://localhost.evil.example/callback' ].filter( item => hasRedirectUri( client, item ))).toEqual([])
  })
})
