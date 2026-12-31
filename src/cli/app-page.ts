import { Problem } from './problem'
import { collectApp } from './github'
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'

import type { AddressInfo } from 'node:net'
import type { CreatedApp, GitHubAddress } from './github'

/** GitHub refuses longer names. */

const MAX_NAME = 34

/** GitHub keeps its code for an hour. */

const TIMEOUT = 60 * 60_000

interface NewApp {
  /** Where GitHub sends editors back to after they signed in. Missing while the site has no address. */
  callback?:      string
  repository:     string
  isOrganization: boolean
}

/**
 * Creates a GitHub App in the developer's browser. GitHub only accepts this from a form, so a small page on
 * this computer has it, and gets the answer.
 *
 * @param open Opens an address in the browser
 * @param save Stores the key. It exists nowhere else, so this comes before anything that can fail.
 */

export async function createApp( address: GitHubAddress, app: NewApp, open: ( url: string ) => void, save: ( created: CreatedApp ) => void ) {

  // Proves that an answer belongs to this run, and not to a link from someone else

  const state = randomBytes( 24 ).toString( 'base64url' )

  let origin    = ''
  let isStarted = false

  const { promise, resolve, reject } = Promise.withResolvers<CreatedApp>()

  const server = createServer( async ( request, response ) => {

    const url = new URL( request.url!, origin )

    const answer = ( status: number, text: string, headers = {}) => {
      response.writeHead( status, {
        'connection':              'close',
        'content-type':            'text/html; charset=utf-8',
        'cache-control':           'no-store',
        'content-security-policy': 'default-src \'none\'; style-src \'unsafe-inline\'; frame-ancestors \'none\'',
        ...headers
      })
      response.end( renderPage( text ))
    }

    // Another name for this computer could belong to someone else's website

    if ( request.headers.host !== new URL( origin ).host || request.method !== 'GET' )
      return answer( 400, 'This address isn\'t right.' )

    if ( url.pathname === '/' )
      return answer( 200, renderForm( address, app, origin, state ))

    const code = url.searchParams.get( 'code' )

    if ( url.pathname !== '/created' || !code || url.searchParams.get( 'state' ) !== state )
      return answer( 404, 'There is nothing here. Go back to your terminal.' )

    // The code works once, so loading the page again must not try it again

    if ( isStarted )
      return answer( 200, 'The app was already created. Go back to your terminal.' )

    isStarted = true

    try {

      const created = await collectApp( address, code )

      save( created )
      answer( 303, 'Continue on GitHub.', { location: getInstallPage( created.page ) })
      resolve( created )

    }
    catch ( error ) {

      answer( 500, 'Something went wrong. Your terminal says more.' )
      reject( error )

    }

  })

  await new Promise<void>(( done, fail ) => server.once( 'error', fail ).listen( 0, '127.0.0.1', done ))

  // Not `localhost`, which can also lead to another program that listens on this computer's second address

  origin = `http://127.0.0.1:${( server.address() as AddressInfo ).port}`

  const timer = setTimeout(() => reject( new Problem( 'No app was created within an hour. Run the command again.' )), TIMEOUT )

  open( `${origin}/` )

  try {

    return await promise

  }
  finally {

    clearTimeout( timer )
    server.close()

  }

}

export function getInstallPage( page: string ) {

  return `${page}/installations/new`

}

// ---- [ PAGES ]

function renderForm({ web }: GitHubAddress, { callback, repository, isOrganization }: NewApp, origin: string, state: string ) {

  const [ owner, name ] = repository.split( '/' ) as [ string, string ]

  // Only the content of the repository, and the addresses of those who sign in, to find the invited one. Only
  // for its owner, and it gets no messages from GitHub. The addresses are called `emails` here, and
  // `email_addresses` once GitHub's API describes the app.

  const manifest = JSON.stringify({
    url:                 `${web}/${repository}`,
    name:                `${name.slice( 0, MAX_NAME - 8 )}-alchemy`,
    public:              false,
    description:         'Publishes what editors change on the site with Alchemy.',
    redirect_url:        `${origin}/created`,
    default_permissions: { contents: 'write', emails: 'read' },
    ...callback && { callback_urls: [ callback ] }
  })

  const action = `${web}/${isOrganization ? `organizations/${owner}/` : ''}settings/apps/new?state=${state}`

  return `
    <form method="post" action="${escapeHtml( action )}">
      <p>GitHub will ask you to confirm a new app for <b>${escapeHtml( repository )}</b>. Your site uses it to publish.</p>
      <p>After that, install it: choose <b>Only select repositories</b> and pick <b>${escapeHtml( name )}</b>.</p>
      <input type="hidden" name="manifest" value="${escapeHtml( manifest )}">
      <button>Continue to GitHub</button>
      <p><small>If GitHub asks you to sign in and then shows an empty form, come back here and try again.</small></p>
    </form>`

}

function renderPage( content: string ) {

  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Set up Alchemy</title>
<style>
  body { max-width: 460px; margin: 15vh auto; padding: 0 24px; color: #1c1a27; font: 17px/1.6 system-ui, sans-serif; }
  button { padding: 11px 18px; border: 0; border-radius: 8px; background: #6d5ae6; color: #fff; font: inherit; cursor: pointer; }
  small { color: #5d5870; }
</style>
<h1>Set up Alchemy</h1>
${content}
</html>`

}

function escapeHtml( text: string ) {

  return text.replaceAll( '&', '&amp;' ).replaceAll( '"', '&quot;' ).replaceAll( '<', '&lt;' )

}
