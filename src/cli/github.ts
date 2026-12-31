import { Problem } from './problem'
import { signAppProof } from '../runtime/server/utils/app-proof'

import type { Client } from './settings'

/** Where editors publish to. */

export interface Target {
  branch:     string
  /** Where the project is in its repository. Empty for the top folder. */
  folder:     string
  repository: string
}

/** Where GitHub is. Tests use a stand-in. */

export interface GitHubAddress {
  api: string
  web: string
}

type ApiAddress = Pick<GitHubAddress, 'api'>

/** The app's id and key, which let a site publish. */

export interface AppKey {
  appId:      string
  privateKey: string
}

export interface CreatedApp extends AppKey, Client {
  /** The app's page on GitHub. */
  page: string
}

/** What GitHub tells about an app. */

export interface AppDetails {
  slug:         string
  owner:        { type: string, login: string }
  html_url:     string
  permissions?: Record<string, string>
}

export interface Installation {
  id:                   number
  permissions?:         { contents?: string }
  repository_selection: string
}

/**
 * Tells whether an account is an organization, which has its own page to create apps.
 *
 * @returns undefined when GitHub doesn't say
 */

export async function isOrganization( address: GitHubAddress, owner: string ) {

  const response = await request( address, `users/${owner}` )

  if ( response.status === 404 )
    throw new Problem( `GitHub has no account named "${owner}".` )

  return response.ok ? ( await response.json() as { type: string }).type === 'Organization' : undefined

}

/** Exchanges the code that GitHub hands out once for the new app's key. */

export async function collectApp( address: GitHubAddress, code: string ): Promise<CreatedApp> {

  const response = await request( address, `app-manifests/${encodeURIComponent( code )}/conversions`, { method: 'POST' })

  if ( !response.ok )
    throw new Problem( `GitHub didn't hand over the app's key (${response.status}). Delete the new app in your GitHub settings, then run the command again.` )

  const { id, pem, html_url: page, client_id: clientId, client_secret: clientSecret } = await response.json() as { id: number, pem: string, html_url: string, client_id: string, client_secret: string }

  return { page, appId: String( id ), clientId, privateKey: pem, clientSecret }

}

/** @returns undefined when the app isn't installed on the repository */

export async function findInstallation( address: ApiAddress, app: AppKey, repository: string ) {

  const response = await request( address, `repos/${repository}/installation`, { token: createProof( app ) })

  if ( response.status === 404 )
    return undefined

  if ( response.status === 401 )
    throw new Problem( 'GitHub doesn\'t accept the app\'s id and key in .env. If the app was deleted, run the command again with --new.' )

  return await readAnswer<Installation>( response )

}

/** Finds what GitHub knows about the app itself. */

export async function findApp( address: ApiAddress, app: AppKey ) {

  const response = await request( address, 'app', { token: createProof( app ) })

  return response.ok ? await response.json() as AppDetails : undefined

}

/** Where the owner of an app changes it. */

export function getSettingsPage({ web }: Pick<GitHubAddress, 'web'>, { slug, owner }: AppDetails ) {

  return `${web}/${owner.type === 'Organization' ? `organizations/${owner.login}/` : ''}settings/apps/${slug}`

}

/** Asks GitHub whether it knows the client, with a token that doesn't exist. */

export async function isKnownAppClient( address: ApiAddress, { clientId, clientSecret }: Client ) {

  const { status } = await request( address, `applications/${encodeURIComponent( clientId )}/token`, {
    body:          { access_token: 'check' },
    method:        'POST',
    authorization: `Basic ${Buffer.from( `${clientId}:${clientSecret}` ).toString( 'base64' )}`
  })

  if ( status >= 500 )
    throw new Problem( `GitHub answered ${status}. Try again in a moment.` )

  // Any other refusal is about the token, and comes only once the client is accepted

  return status !== 401

}

/**
 * Makes sure that publishing can work, without changing anything.
 *
 * @returns what is worth a look, although it works
 * @throws {Problem} when it can't work
 */

export async function inspectAccess( address: ApiAddress, app: AppKey, installation: Installation, target: Target ) {

  if ( installation.permissions?.contents !== 'write' )
    throw new Problem( 'The app may not write. Set its "Contents" permission to "Read and write" on GitHub, and accept the change where the app is installed.' )

  const isProtected = await checkRepository( address, app, installation, target )

  return [
    ...installation.repository_selection === 'all' ? [ 'The app can reach all repositories of this account. "Only select repositories" is safer.' ] : [],
    ...isProtected ? [ `The branch "${target.branch}" is protected. Allow the app to push to it, or publishing is refused.` ] : []
  ]

}

/** @returns whether the branch has rules that could refuse a commit */

async function checkRepository( address: ApiAddress, app: AppKey, installation: Installation, target: Target ) {

  const { token } = await readAnswer<{ token: string }>( await request( address, `app/installations/${installation.id}/access_tokens`, {
    token:  createProof( app ),
    body:   { permissions: { contents: 'write' }, repositories: [ target.repository.split( '/' )[1] ] },
    method: 'POST'
  }))

  const path   = `repos/${target.repository}`
  const branch = await request( address, `${path}/branches/${encodeURIComponent( target.branch )}`, { token })

  if ( branch.status === 404 )
    throw new Problem( `The repository has no branch "${target.branch}" on GitHub. Push it first, or name another one with --branch.` )

  const { protected: isProtected } = await readAnswer<{ protected: boolean }>( branch )

  const folder = target.folder ? `${target.folder.split( '/' ).map( encodeURIComponent ).join( '/' )}/` : ''
  const file   = await request( address, `${path}/contents/${folder}package.json?ref=${encodeURIComponent( target.branch )}`, { token })

  if ( file.status === 404 )
    throw new Problem( `The branch "${target.branch}" has no ${folder}package.json on GitHub. Push your site first, or check \`alchemy.github.folder\`.` )

  if ( !file.ok )
    await readAnswer( file )

  return isProtected

}

function createProof({ appId, privateKey }: AppKey ) {

  try {

    return signAppProof( appId, privateKey )

  }
  catch {

    throw new Problem( 'The private key in .env can\'t be read. Run the command again with --new.' )

  }

}

async function readAnswer<T>( response: Response ) {

  if ( !response.ok )
    throw new Problem( `GitHub answered ${response.status}. Try again in a moment.` )

  return await response.json() as T

}

async function request({ api }: ApiAddress, path: string, { body, token, method, authorization = token && `Bearer ${token}` }: { body?: object, token?: string, method?: string, authorization?: string } = {}) {

  try {

    return await fetch( `${api}/${path}`, {
      body:     body && JSON.stringify( body ),
      method,

      // Following a redirect could hand the token to another server

      redirect: 'error',
      signal:   AbortSignal.timeout( 15_000 ),
      headers:  {
        'accept':               'application/vnd.github+json',
        'user-agent':           'nuxt-alchemy',
        'x-github-api-version': '2026-03-10',
        ...authorization && { authorization }
      }
    })

  }
  catch {

    throw new Problem( 'GitHub can\'t be reached. Check your connection and run the command again.' )

  }

}
