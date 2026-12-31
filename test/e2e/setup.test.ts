import { setUp } from '../../src/cli/setup'
import { startGitHub } from './fake-github'
import { startGoogle } from './fake-google-server'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { it, expect, describe, afterEach, beforeEach } from 'vitest'
import { rmSync, statSync, mkdtempSync, readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'

import type { SetupOptions } from '../../src/cli/setup'

let github: Awaited<ReturnType<typeof startGitHub>>
let google: Awaited<ReturnType<typeof startGoogle>>
let root:   string
let said:   string[]
let pages:  string[]
let asked:  string[]

const WEB    = 'https://github.example'
const APP_ID = 'NUXT_ALCHEMY_GITHUB_APP_ID="12345"'

const git     = ( ...values: string[] ) => execFileSync( 'git', values, { cwd: root, stdio: 'pipe' })
const readEnv = () => readFileSync( join( root, '.env' ), 'utf8' )
const unescape = ( text: string ) => text.replaceAll( '&quot;', '"' ).replaceAll( '&lt;', '<' ).replaceAll( '&amp;', '&' )

/** Does in the browser what a developer would do, up to GitHub's answer. */
async function openForm( url: string ) {
  const html     = await ( await fetch( url )).text()
  const action   = unescape( html.match( /action="(.*?)"/ )![1]! )
  const manifest = JSON.parse( unescape( html.match( /name="manifest" value="(.*?)"/ )![1]! ))
  return { action, manifest, state: new URL( action ).searchParams.get( 'state' )! }
}

async function confirm( url: string ) {
  const { manifest, state } = await openForm( url )
  const response = await fetch( `${manifest.redirect_url}?code=one-time-code&state=${state}`, { redirect: 'manual' })
  pages.push( response.headers.get( 'location' )! )
}

/** Without the race, a problem in the browser would leave the command waiting, as it does for a real developer. */
const start = ( options: Partial<SetupOptions> = {}) => new Promise<void>(( done, fail ) => setUp({
  folder:   root,
  address:  { api: github.settings.NUXT_ALCHEMY_GITHUB_API_URL, web: WEB, google: google.url },
  patience: { total: 300, step: 20 },
  ask:      async question => { asked.push( question ); return '' },
  say:      text => { said.push( text ) },
  open:     url => { confirm( url ).catch( fail ) },
  ...options
}).then( done, fail ))

beforeEach( async () => {
  said   = []
  pages  = []
  asked  = []
  github = await startGitHub({ 'package.json': '{}', 'sites/shop/package.json': '{}' })
  // Next to the project's own packages, where its config can find Nuxt
  mkdirSync( resolve( 'node_modules/.cache' ), { recursive: true })
  google = await startGoogle()
  root = mkdtempSync( resolve( 'node_modules/.cache/setup-' ))
  git( 'init', '-b', 'main' )
  git( 'remote', 'add', 'origin', 'git@github.com:acme/bakery.git' )
  writeFileSync( join( root, '.gitignore' ), '.env\n' )
  writeFileSync( join( root, 'nuxt.config.ts' ), 'export default defineNuxtConfig({})' )
})

afterEach( async () => {
  await github.stop()
  await google.stop()
  rmSync( root, { recursive: true, force: true })
})

describe( 'a new app', () => {
  it( 'is created with few permissions, and its key goes to .env only', async () => {
    writeFileSync( join( root, '.env' ), '# Ours\nOTHER="kept"\nNUXT_ALCHEMY_GITHUB_PRIVATE_KEY="old\nkey"\nLAST=1' )
    let form: Awaited<ReturnType<typeof openForm>>
    await start({ open: async url => { form = await openForm( url ); await confirm( url ) } })
    expect( asked ).toEqual([ expect.stringContaining( 'Address of the live site' ), 'Repository on GitHub, as owner/name [acme/bakery]: ', 'Add it now? [Y/n]: ' ])
    expect( form!.action ).toBe( `${WEB}/organizations/acme/settings/apps/new?state=${form!.state}` )
    expect( form!.manifest ).toEqual({
      url:                 `${WEB}/acme/bakery`,
      name:                'bakery-alchemy',
      public:              false,
      description:         expect.any( String ),
      redirect_url:        expect.stringMatching( /^http:\/\/127\.0\.0\.1:\d+\/created$/ ),
      default_permissions: { contents: 'write', emails: 'read' }
    })
    expect( pages ).toEqual([ 'https://github.example/apps/bakery-alchemy/installations/new' ])
    expect( readEnv()).toBe( `# Ours\nOTHER="kept"\nLAST=1\n${APP_ID}\nNUXT_ALCHEMY_GITHUB_PRIVATE_KEY="${github.settings.NUXT_ALCHEMY_GITHUB_PRIVATE_KEY.replace( /\\n$/, '' )}"\nNUXT_ALCHEMY_GITHUB_CLIENT_ID="known-id"\nNUXT_ALCHEMY_GITHUB_CLIENT_SECRET="known-secret"\n` )
    expect( statSync( join( root, '.env' )).mode & 0o777 ).toBe( 0o600 )
    expect( said.join( '\n' )).toContain( 'github: { repository: \'acme/bakery\', branch: \'main\' }' )
    expect( said.join( '\n' )).not.toMatch( /PRIVATE KEY|MII|known-secret/ )
  })
  it( 'is only taken from an answer to this run', async () => {
    let answers: number[] = []
    await start({ open: async url => {
      const { manifest, state } = await openForm( url )
      const load = async ( query: string ) => ( await fetch( `${manifest.redirect_url}${query}`, { redirect: 'manual' })).status
      answers = [ await load( '?code=one-time-code' ), await load( '?code=one-time-code&state=wrong' ), await load( `?state=${state}` ) ]
      expect( existsSync( join( root, '.env' ))).toBe( false )
      await confirm( url )
    } })
    expect( answers ).toEqual([ 404, 404, 404 ])
  })
  it( 'isn\'t started when Git would keep the key', async () => {
    writeFileSync( join( root, '.gitignore' ), '' )
    await expect( start()).rejects.toThrow( 'Git doesn\'t ignore .env' )
    expect( github.calls ).toEqual([])
  })
  it( 'says what to do when GitHub keeps the key', async () => {
    github.failWhen( call => call.path.startsWith( '/app-manifests' ) ? { status: 500 } : undefined )
    await expect( start()).rejects.toThrow( 'Delete the new app' )
    expect( existsSync( join( root, '.env' ))).toBe( false )
  })
})

describe( 'an app that exists', () => {
  it( 'is waited for, and an interrupted run continues', async () => {
    github.setInstalled( false )
    await expect( start()).rejects.toThrow( 'it continues from here' )
    const before = readEnv()
    setTimeout(() => github.setInstalled( true ), 60 )
    await start({ open: () => { throw new Error( 'No second app' ) } })
    expect( readEnv()).toBe( before )
    expect( said.join( '\n' )).toContain( 'https://github.example/apps/bakery-alchemy/installations/new' )
  })
  it( 'is replaced only when asked to', async () => {
    writeFileSync( join( root, '.env' ), `NUXT_ALCHEMY_GITHUB_APP_ID=999\nNUXT_ALCHEMY_GITHUB_PRIVATE_KEY="${github.settings.NUXT_ALCHEMY_GITHUB_PRIVATE_KEY}"\n` )
    await expect( start()).rejects.toThrow( '--new' )
    await start({ isNew: true })
    expect( readEnv()).toContain( APP_ID )
    expect( readEnv()).not.toContain( '999' )
  })
})

describe( 'the project', () => {
  it( 'decides where to publish, so nothing is asked', async () => {
    writeFileSync( join( root, 'nuxt.config.ts' ), 'export default defineNuxtConfig({ modules: [ \'@nuxt/content\', \'nuxt-alchemy\' ], alchemy: { github: { repository: \'acme/bakery\', branch: \'main\' } } })' )
    git( 'remote', 'remove', 'origin' )
    github.setProtected( true )
    await start()
    expect( asked ).toEqual([ expect.stringContaining( 'Address of the live site' ) ])
    expect( said.join( '\n' )).toContain( 'is protected' )
    expect( said.join( '\n' )).toContain( 'nuxt.config.ts has everything' )
  })
  it( 'may be in a folder of its repository', async () => {
    const folder = join( root, 'sites/shop' )
    mkdirSync( folder, { recursive: true })
    writeFileSync( join( folder, 'nuxt.config.ts' ), 'export default defineNuxtConfig({})' )
    await start({ folder })
    expect( existsSync( join( folder, '.env' ))).toBe( true )
    expect( said.join( '\n' )).toContain( 'folder: \'sites/shop\'' )
  })
  it( 'has to be on GitHub, on that branch', async () => {
    await expect( start({ branch: 'gone' })).rejects.toThrow( 'no branch "gone"' )
    await expect( start({ repository: 'acme' })).rejects.toThrow( 'owner/name' )
  })
})

describe( 'nuxt.config.ts', () => {
  const config = () => readFileSync( join( root, 'nuxt.config.ts' ), 'utf8' )
  it( 'gets what is missing, once the developer agrees', async () => {
    await start({ ask: async question => question.startsWith( 'Add it' ) ? 'n' : '' })
    expect( config()).toBe( 'export default defineNuxtConfig({})' )
    await start()
    expect( config()).toContain( 'modules: [ \'@nuxt/content\', \'nuxt-alchemy\' ]' )
    expect( config()).toContain( 'github: { repository: \'acme/bakery\', branch: \'main\' }' )
    const before = config()
    await start()
    expect( config()).toBe( before )
    expect( readdirSync( root ).filter( name => name.startsWith( 'nuxt.config' ))).toEqual([ 'nuxt.config.ts' ])
  })
  it( 'is left alone when it is written in an unusual way', async () => {
    const text = 'const config = { modules: [] }\nexport default config'
    writeFileSync( join( root, 'nuxt.config.ts' ), text )
    await start()
    expect( config()).toBe( text )
    expect( said.join( '\n' )).toContain( 'Add it to nuxt.config.ts yourself' )
  })
})

describe( 'signing in', () => {
  /** Answers one question after another, and skips those before the first. */
  const answer = ( ...answers: [ string, string ][] ) => async ( question: string, isHidden = false ) => {
    asked.push( `${question}${isHidden ? '(hidden)' : ''}` )
    return question.includes( answers[0]?.[0] ?? '\0' ) ? answers.shift()![1] : ''
  }
  it( 'works with GitHub alone, through the app that publishes', async () => {
    let manifest: Record<string, unknown> = {}
    await start({
      open: async url => { ( { manifest } = await openForm( url )); await confirm( url ) },
      ask:  answer( [ 'Address', 'bakery.example' ], [ 'Email', 'ana@example.com' ] )
    })
    expect( manifest.callback_urls ).toEqual([ 'https://bakery.example/api/_alchemy/github/callback' ])
    expect( readEnv()).toContain( 'NUXT_ALCHEMY_SITE_URL="https://bakery.example"\nNUXT_ALCHEMY_EDITORS="ana@example.com"\n' )
    expect( readEnv()).not.toContain( 'GOOGLE' )
    const text = said.join( '\n' )
    expect( text ).toContain( 'Members of acme can sign in with GitHub' )
    expect( text ).toContain( `${WEB}/organizations/acme/settings/apps/bakery-alchemy/advanced` )
    expect( text ).not.toMatch( /callback URL|test users|known-secret/ )
    // An app that was there before may have another address
    said = []
    await start({ open: () => { throw new Error( 'Nothing to open' ) } })
    expect( said.join( '\n' )).toContain( 'https://bakery.example/api/_alchemy/github/callback' )
  })
  it( 'works with a client that Google knows', async () => {
    let opened = ''
    await start({
      open: url => { if ( url.includes( 'google' )) opened = url; else void confirm( url ) },
      ask:  answer( [ 'Address', 'http://bakery.example' ], [ 'Address', 'bakery.example/' ], [ 'Google too', 'y' ], [ 'Client ID', 'known-id' ], [ 'secret', 'wrong' ], [ 'Client ID', 'known-id' ], [ 'secret', 'known-secret' ], [ 'Email', 'ana' ], [ 'Email', 'ana@example.com, bo@example.com' ] )
    })
    expect( opened ).toBe( 'https://console.cloud.google.com/auth/clients' )
    expect( readEnv()).toContain( 'NUXT_ALCHEMY_SITE_URL="https://bakery.example"\nNUXT_ALCHEMY_GOOGLE_CLIENT_ID="known-id"\nNUXT_ALCHEMY_GOOGLE_CLIENT_SECRET="known-secret"\nNUXT_ALCHEMY_EDITORS="ana@example.com,bo@example.com"\n' )
    const text = said.join( '\n' )
    expect( text ).toContain( 'https://bakery.example/api/_alchemy/google/callback' )
    expect( text ).toContain( 'Google doesn\'t accept these' )
    expect( text ).toContain( 'add them as test users' )
    expect( text ).not.toMatch( /known-secret|PRIVATE KEY/ )
    expect( asked.filter( question => question.endsWith( '(hidden)' ))).toHaveLength( 2 )
    // Once more: everything is there, and Enter keeps it
    const before = readEnv().split( '\n' ).sort()
    asked = []
    await start({ open: () => { throw new Error( 'Nothing to open' ) } })
    expect( asked ).toEqual([ expect.stringContaining( '[https://bakery.example]' ), expect.stringContaining( '[ana@example.com,bo@example.com]' ) ])
    expect( readEnv().split( '\n' ).sort()).toEqual( before )
  })
  it( 'can wait', async () => {
    writeFileSync( join( root, '.env' ), `NUXT_ALCHEMY_GITHUB_APP_ID=12345\nNUXT_ALCHEMY_GITHUB_PRIVATE_KEY="${github.settings.NUXT_ALCHEMY_GITHUB_PRIVATE_KEY}"\n` )
    await start({ ask: answer( [ 'Address', 'bakery.example' ]), open: url => { if ( !url.includes( 'google' )) void confirm( url ) } })
    expect( said.join( '\n' )).toContain( 'Without a Google client' )
    expect( readEnv()).not.toContain( 'GOOGLE' )
  })
})
