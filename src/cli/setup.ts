import { Problem } from './problem'
import { setTimeout as wait } from 'node:timers/promises'
import { saveSettings } from './env-file'
import { createApp, getInstallPage } from './app-page'
import { readProject, isEnvIgnored } from './project'
import { isKnownClient } from './google'
import { changeConfig, describeConfig } from './config-file'
import { findApp, inspectAccess, isOrganization, getSettingsPage, findInstallation } from './github'

import {
  names,
  isEmail,
  getAppKey,
  getClient,
  readEmails,
  readOrigin,
  getCallback,
  isOwnComputer,
  readSiteSettings
} from './settings'

import type { Client } from './settings'
import type { Project } from './project'
import type { AppKey, Target, CreatedApp, GitHubAddress } from './github'

const GOOGLE_PAGE   = 'https://console.cloud.google.com/auth/clients'
const AUDIENCE_PAGE = 'https://console.cloud.google.com/auth/audience'

export interface SetupOptions {
  /** Creates another app, also when `.env` already has one. */
  isNew?:      boolean
  branch?:     string
  /** The project's folder. */
  folder:      string
  address:     GitHubAddress & { google: string }
  repository?: string
  /** How long to wait for the installation, and between two looks at it, in milliseconds. */
  patience?:   { total: number, step: number }
  /** With `isHidden`, the answer isn't shown while it is typed. */
  ask:         ( question: string, isHidden?: boolean ) => Promise<string>
  say:         ( text: string ) => void
  open:        ( url: string ) => void
}

/** Prepares a site for its editors, or continues where an earlier run stopped. */

export async function setUp( options: SetupOptions ) {

  const project = await readProject( options.folder )

  // Checked first, because the key exists only once and has to be saved right away

  if ( !isEnvIgnored( options.folder ))
    throw new Problem( 'Git doesn\'t ignore .env, so the key could end up on GitHub. Add a line ".env" to .gitignore, then run the command again. If Git already tracks the file, also run: git rm --cached .env' )

  // Known before the app is created, because GitHub has to know where to send editors back to

  const origin = await askOrigin( options, readSiteSettings( options.folder, {}).siteUrl )

  const { target, isNewApp } = await setUpGitHub( options, project, origin )

  await setUpConfig( options, project, target )
  await setUpSignIn( options, origin, isNewApp )

  sayNextSteps( options )

}

// ---- [ GITHUB ]

/** Lets the site publish with a GitHub App of its own. */

async function setUpGitHub( options: SetupOptions, project: Project, origin: string | undefined ) {

  const { say, open, folder, address } = options

  const target: Target = {
    branch:     options.branch ?? project.branch,
    folder:     project.folder,
    repository: options.repository ?? await chooseRepository( options, project )
  }

  if ( !/^[\w.-]+\/[\w.-]+$/.test( target.repository ))
    throw new Problem( 'Write the repository as owner/name, such as octocat/bakery.' )

  let app = options.isNew ? undefined : getAppKey( readSiteSettings( folder, {}))

  const isNewApp = !app

  if ( app )
    say( '✓ .env already has a GitHub App' )

  else {

    say( `\nCreating a GitHub App for ${target.repository}.` )

    app = await createApp( address, {
      callback:       origin && getCallback( 'github', origin ),
      repository:     target.repository,
      isOrganization: await isOrganization( address, target.repository.split( '/' )[0]! ) ?? await askOrganization( options, target.repository )
    }, open, created => saveApp( folder, created ))

    say( '✓ The app is created, and its key is in .env' )

  }

  const installation = await waitForInstallation( options, app, target.repository )

  say( `✓ The app is installed on ${target.repository}` )

  for ( const notice of await inspectAccess( address, app, installation, target ))
    say( `! ${notice}` )

  say( `✓ Alchemy can publish to the branch "${target.branch}"` )

  return { target, isNewApp }

}

async function chooseRepository({ ask }: SetupOptions, { repository, isConfigured }: { repository?: string, isConfigured: boolean }) {

  if ( repository && isConfigured )
    return repository

  return await ask( `Repository on GitHub, as owner/name${repository ? ` [${repository}]` : ''}: ` ) || repository || ''

}

async function askOrganization({ ask }: SetupOptions, repository: string ) {

  return /^y/i.test( await ask( `Is "${repository.split( '/' )[0]}" an organization on GitHub? [y/N]: ` ))

}

function saveApp( folder: string, { page, appId, clientId, privateKey, clientSecret }: CreatedApp ) {

  try {

    saveSettings( folder, { [names.appId]: appId, [names.privateKey]: privateKey, [names.githubId]: clientId, [names.githubSecret]: clientSecret })

  }
  catch {

    throw new Problem( `.env can't be written, so the app's key is lost. Delete the app at ${page}, solve this, and run the command again.` )

  }

}

/** Looks until the developer has installed the app in the browser. */

async function waitForInstallation({ say, open, address, patience = { total: 15 * 60_000, step: 3000 } }: SetupOptions, app: AppKey, repository: string ) {

  const end = Date.now() + patience.total

  let installation = await findInstallation( address, app, repository )

  if ( installation )
    return installation

  const page = ( await findApp( address, app ))?.html_url

  say( `\nInstall the app on ${repository}: choose "Only select repositories" and pick it.` )

  // A new app's page is already open

  if ( page )
    say( `If the page isn't open: ${getInstallPage( page )}` )

  while ( !installation && Date.now() < end ) {

    await wait( patience.step )

    installation = await findInstallation( address, app, repository )

  }

  if ( !installation )
    throw new Problem( `The app isn't installed on ${repository} yet. In an organization, an owner may have to approve it. Then run the command again: it continues from here.` )

  return installation

}

// ---- [ CONFIG ]

/** Adds what nuxt.config.ts doesn't have yet, once the developer agrees. */

async function setUpConfig({ say, ask, folder }: SetupOptions, { branch, modules, repository, isConfigured }: Project, target: Target ) {

  const change = {
    github:  isConfigured && repository === target.repository && branch === target.branch ? undefined : target,
    modules: [ '@nuxt/content', 'nuxt-alchemy' ].filter( name => !modules.includes( name ))
  }

  if ( !change.github && !change.modules.length )
    return say( '✓ nuxt.config.ts has everything' )

  const text = describeConfig( change )

  say( `\nnuxt.config.ts needs this:\n\n${text}\n` )

  const name = /^n/i.test( await ask( 'Add it now? [Y/n]: ' )) ? undefined : await changeConfig( folder, change )

  say( name ? `✓ Added to ${name}` : '! Add it to nuxt.config.ts yourself. Nothing was changed there.' )

}

// ---- [ SIGNING IN ]

/** Lets editors sign in, with GitHub, Google or both. */

async function setUpSignIn( options: SetupOptions, origin: string | undefined, isNewApp: boolean ) {

  const { say, ask, folder } = options

  if ( !origin )
    return say( '! Without the address of the live site, editors can\'t sign in there. Run the command again when you know it.' )

  saveSettings( folder, { [names.siteUrl]: origin })

  const hasGitHub = await describeGitHub( options, origin, isNewApp )
  const hasGoogle = await setUpGoogle( options, origin, hasGitHub )

  if ( !hasGitHub && !hasGoogle )
    return say( '! Without a Google client, editors can\'t sign in. Run the command again to continue here.' )

  const emails = await askEmails( ask, say, readSiteSettings( folder, {}).editors )

  if ( !emails )
    return say( '! Nobody may edit yet. Run the command again to add people.' )

  saveSettings( folder, { [names.editors]: emails })

  say( '✓ The people who may edit are in .env' )

  if ( hasGoogle )
    say( `! While the app is in testing at Google, add them as test users there too: ${AUDIENCE_PAGE}` )

}

/**
 * Says who can sign in with GitHub. The app that publishes does this too.
 *
 * @returns false when it can't be used
 */

async function describeGitHub({ say, folder, address }: SetupOptions, origin: string, isNewApp: boolean ) {

  const settings = readSiteSettings( folder, {})
  const app      = getClient( 'github', settings ) && await findApp( address, getAppKey( settings )! )

  if ( !app )
    return false

  const page = getSettingsPage( address, app )

  // GitHub only lets the owner use an app that is private, and doesn't tell whether it is

  say( `\n✓ ${app.owner.type === 'Organization' ? `Members of ${app.owner.login}` : app.owner.login} can sign in with GitHub. For others, set up Google too, or make the app public: ${page}/advanced` )

  if ( !isNewApp )
    say( `! The app needs this callback URL. Check it at ${page}\n\n  ${getCallback( 'github', origin )}\n` )

  return true

}

/**
 * Lets editors sign in with their Google account.
 *
 * @param canSkip Whether they can already sign in another way
 * @returns whether they can
 */

async function setUpGoogle( options: SetupOptions, origin: string, canSkip: boolean ) {

  const { say, ask, folder, address } = options

  const client = getClient( 'google', readSiteSettings( folder, {}))

  if ( client && await isKnownClient( address.google, client )) {

    say( `✓ .env already has a Google client. It needs this redirect address:\n\n  ${getCallback( 'google', origin )}\n` )

    return true

  }

  if ( canSkip && !client && !/^y/i.test( await ask( 'Set up signing in with Google too? [y/N]: ' )))
    return false

  const created = await askClient( options, origin )

  if ( !created )
    return false

  saveSettings( folder, { [names.googleId]: created.clientId, [names.googleSecret]: created.clientSecret })

  say( '✓ Google knows the client, and it is in .env' )

  return true

}

async function askOrigin({ ask, say }: SetupOptions, saved: string ) {

  // Trying things out on this computer needs no address

  const known = saved && readOrigin( saved )
  const shown = known && !isOwnComputer( new URL( known ).hostname ) ? known : undefined

  while ( true ) {

    const answer = await ask( `\nAddress of the live site, such as https://example.com${shown ? ` [${shown}]` : ''}: ` )

    if ( !answer )
      return shown

    const origin = readOrigin( answer )

    if ( origin?.startsWith( 'https:' ))
      return origin

    say( '! Editors can only sign in at an address with https://.' )

  }

}

/** Asks until Google accepts what was entered. An empty answer stops. */

async function askClient({ ask, say, open, address }: SetupOptions, origin: string ): Promise<Client | undefined> {

  say( `
Create a client at Google, so that editors can sign in:

  1. Choose "Create client", and "Web application" as its type.
  2. Under "Authorized redirect URIs", add:

     ${getCallback( 'google', origin )}

  3. Copy the client's id and secret to here.
` )

  open( GOOGLE_PAGE )

  while ( true ) {

    const clientId     = await ask( 'Client ID: ' )
    const clientSecret = clientId && await ask( 'Client secret (stays hidden): ', true )

    if ( !clientSecret )
      return undefined

    if ( await isKnownClient( address.google, { clientId, clientSecret }))
      return { clientId, clientSecret }

    say( '! Google doesn\'t accept these. Copy both again. A new client can take a few minutes.' )

  }

}

async function askEmails( ask: SetupOptions['ask'], say: SetupOptions['say'], saved: string ) {

  while ( true ) {

    const emails  = readEmails( await ask( `Email addresses that may edit, separated by commas${saved ? ` [${saved}]` : ''}: ` ) || saved )
    const unusual = emails.find( email => !isEmail( email ))

    if ( !unusual )
      return emails.join( ',' )

    say( `! "${unusual}" isn't an email address.` )

    // What was saved before can be wrong as well

    saved = ''

  }

}

function sayNextSteps({ say, folder }: SetupOptions ) {

  const settings = readSiteSettings( folder, {})
  const present  = Object.entries( names ).filter(([ key ]) => settings[key as keyof typeof names] ).map(([ , name ]) => name )

  say( `\nYour live site needs these settings from .env as well. Enter them at your host, and keep the key and the secrets to yourself:\n\n  ${present.join( '\n  ' )}\n\nTo see whether everything is right: npx nuxt-alchemy check\n` )

}
