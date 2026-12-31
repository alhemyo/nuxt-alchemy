/** Signs in the way a browser does, with Google and GitHub replaced by `fake-google.mjs`. */

export const googleSettings = {
  NUXT_ALCHEMY_EDITORS:              'ana@example.com, Boris@Example.com',
  NUXT_ALCHEMY_GOOGLE_CLIENT_ID:     'test-client',
  NUXT_ALCHEMY_GOOGLE_CLIENT_SECRET: 'test-secret'
}

interface LoginOptions {
  to?:     string
  state?:  string
  claims?: Record<string, unknown>
}

export async function signIn( url: string, email: string, { to = '/', state, claims }: LoginOptions = {}) {
  const start    = await fetch( `${url}/api/_alchemy/google/login?to=${encodeURIComponent( to )}`, { redirect: 'manual' })
  const google   = new URL( start.headers.get( 'location' )!, url )
  const token    = { iss: 'https://accounts.google.com', aud: 'test-client', sub: `id-${email}`, exp: Date.now() / 1000 + 60, name: email.split( '@' )[0], email, email_verified: true, nonce: google.searchParams.get( 'nonce' ), ...claims }
  const code     = Buffer.from( JSON.stringify({ challenge: google.searchParams.get( 'code_challenge' ), claims: token })).toString( 'base64url' )
  const callback = await fetch( `${url}/api/_alchemy/google/callback?code=${code}&state=${state ?? google.searchParams.get( 'state' )}`, {
    redirect: 'manual',
    headers:  { cookie: getCookies( start ) }
  })
  return { google, cookie: getCookies( callback ), location: callback.headers.get( 'location' ), setCookies: callback.headers.getSetCookie() }
}

interface Person {
  user?:   Record<string, unknown>
  emails?: { email: string, primary: boolean, verified: boolean }[]
}

export const gitHubSettings = {
  NUXT_ALCHEMY_GITHUB_CLIENT_ID:     'test-client',
  NUXT_ALCHEMY_GITHUB_CLIENT_SECRET: 'test-secret'
}

export async function signInWithGitHub( url: string, { user, emails }: Person, { to = '/', state }: LoginOptions = {}) {
  const start    = await fetch( `${url}/api/_alchemy/github/login?to=${encodeURIComponent( to )}`, { redirect: 'manual' })
  const github   = new URL( start.headers.get( 'location' )!, url )
  const person   = { emails, user: { id: 7, name: null, login: 'octocat', avatar_url: 'https://avatars.githubusercontent.com/u/7?v=4', ...user } }
  const code     = Buffer.from( JSON.stringify({ challenge: github.searchParams.get( 'code_challenge' ), person })).toString( 'base64url' )
  const callback = await fetch( `${url}/api/_alchemy/github/callback?code=${code}&state=${state ?? github.searchParams.get( 'state' )}`, { redirect: 'manual', headers: { cookie: getCookies( start ) } })
  return { github, start, cookie: getCookies( callback ), location: callback.headers.get( 'location' ) }
}

function getCookies( response: Response ) {
  return response.headers.getSetCookie().map( cookie => cookie.split( ';' )[0]! ).filter( cookie => !cookie.endsWith( '=' )).join( '; ' )
}
