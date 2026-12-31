import { it, vi, expect, afterEach } from 'vitest'
import { getGitHubProfile } from '../../src/runtime/server/utils/github-login'
import { createLoginAttempt, readLoginAttempt } from '../../src/runtime/server/utils/login-attempt'

const app     = { origin: 'https://a.example', clientId: 'id', clientSecret: 'secret', redirectUri: 'https://a.example/callback' }
const attempt = createLoginAttempt( 'github', '/' )

const answer = ( answers: Record<string, unknown> ) => {
  const calls: [ string, RequestInit ][] = []
  vi.stubGlobal( 'fetch', vi.fn( async ( url: string, options: RequestInit ) => {
    calls.push([ url, options ])
    const found = Object.entries( answers ).find(([ path ]) => url.includes( path ))
    return found ? Response.json( found[1] ) : new Response( null, { status: 500 })
  }))
  return calls
}

afterEach(() => vi.unstubAllGlobals())

const user   = { id: 7, name: 'Ana', login: 'ana', avatar_url: 'https://evil.example/a.png' }
const emails = [ { email: 'Old@example.com', primary: false, verified: true }, { email: 'ana@example.com', primary: true, verified: true }, { email: 'x@example.com', primary: false, verified: false } ]

it( 'reads who someone is, and gives the token back', async () => {
  const calls = answer({ access_token: { access_token: 'ghu_1' }, 'user/emails': emails, '/user': user, '/applications/': {} })
  expect( await getGitHubProfile( app, 'code', attempt, 'https://api.example' )).toEqual({ id: '7', name: 'Ana', emails: [ 'ana@example.com', 'old@example.com' ], picture: undefined })
  const [ url, options ] = calls.at( -1 )!
  expect([ url, options.method, options.body ]).toEqual([ 'https://api.example/applications/id/token', 'DELETE', '{"access_token":"ghu_1"}' ])
})

it( 'gives the token back when something goes wrong, and signs nobody in', async () => {
  const calls = answer({ 'login/oauth': { access_token: 'ghu_1' } })
  expect( await getGitHubProfile( app, 'code', attempt, 'https://api.example' )).toBeUndefined()
  expect( calls.at( -1 )![1].method ).toBe( 'DELETE' )
})

it( 'signs nobody in when GitHub refuses the code', async () => {
  const calls = answer({ access_token: { error: 'bad_verification_code' } })
  expect( await getGitHubProfile( app, 'code', attempt, 'https://api.example' )).toBeUndefined()
  expect( calls ).toHaveLength( 1 )
})

it( 'only reads an attempt that was started with the same provider', () => {
  expect( readLoginAttempt( 'github', JSON.stringify( attempt ))).toEqual( attempt )
  expect( readLoginAttempt( 'google', JSON.stringify( attempt ))).toBeUndefined()
  expect( readLoginAttempt( 'github', '{' )).toBeUndefined()
})
