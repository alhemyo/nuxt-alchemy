import { Problem } from './problem'
import { loadNuxt } from '@nuxt/kit'
import { readModules, readProject, isEnvIgnored, isInRepository } from './project'
import { isKnownClient } from './google'
import { findApp, inspectAccess, findInstallation, isKnownAppClient } from './github'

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

import type { Target } from './github'
import type { Project } from './project'
import type { Provider } from './settings'
import type { Finding, CheckGroup } from '../runtime/types'

const NODE = [ 22, 13 ]

export interface CheckOptions {
  /** The project's folder. */
  folder:    string
  address:   { api: string, google: string }
  /** Settings of the computer itself, which count more than `.env`. */
  computer?: Record<string, string | undefined>
  say:       ( text: string ) => void
}

type Settings = ReturnType<typeof readSiteSettings>

const TITLES = { site: 'Your site', github: 'Publishing to GitHub', signIn: 'Signing in', live: 'The live site' }

/** Each has to know where to send editors back to. */

const PROVIDERS: { id: Provider, text: string }[] = [
  { id: 'github', text: 'At GitHub, the app needs this callback URL' },
  { id: 'google', text: 'At Google, the client needs this redirect address' }
]

const SETUP = 'Run `npx nuxt-alchemy setup`.'

const right   = ( text: string ): Finding => ({ mark: '✓', text })
const notice  = ( text: string ): Finding => ({ mark: '!', text })
const wrong   = ( text: string ): Finding => ({ mark: '✗', text })
const missing = ( text: string ): Finding => ({ mark: '✗', text, canWait: true, needsSetup: true })

/** Someone who just started has no repository yet, and everything else comes after it. */

const NO_REPOSITORY: Finding = { mark: '✗', canWait: true, text: 'This folder isn\'t in a Git repository yet. Publishing needs one.' }

/**
 * Looks at everything a site needs before people can edit it. Nothing is changed, and no key is shown.
 *
 * @returns whether nothing is wrong
 */

export async function check({ say, folder, address, computer }: CheckOptions ) {

  const groups = await findProblems({ folder, address, computer })

  for ( const { title, findings } of groups )
    say( `\n${title}\n${findings.map(({ mark, text, needsSetup }) => `  ${mark} ${text}${needsSetup ? ` ${SETUP}` : ''}` ).join( '\n' )}` )

  const count = groups.flatMap( group => group.findings ).filter( finding => finding.mark === '✗' ).length

  say( count ? `\n${count === 1 ? 'One thing has' : `${count} things have`} to be solved.` : '\nEverything is ready.' )

  return !count

}

async function findProblems({ folder, address, computer }: Omit<CheckOptions, 'say'> ): Promise<CheckGroup[]> {

  if ( !isInRepository( folder ))
    return [ { title: TITLES.site, findings: [ ...await checkSite( folder, await readModules( folder )), NO_REPOSITORY ] } ]

  const project  = await readProject( folder )
  const settings = readSiteSettings( folder, computer )

  const [ site, others ] = await Promise.all([ checkSite( folder, project.modules ), checkServices( address, project, settings ) ])

  return [ { title: TITLES.site, findings: [ ...site, ...checkEnv( folder ) ] }, ...others ]

}

/**
 * Looks at the same things for a site that is running, which already knows whether its pages are in order.
 *
 * @param notices What Alchemy said when the site started
 */

export async function checkRunningSite({ folder, address, notices }: Pick<CheckOptions, 'folder' | 'address'> & { notices: string[] }): Promise<CheckGroup[]> {

  const site = notices.length ? notices.map( notice ) : [ right( PAGES_RIGHT ) ]

  if ( !isInRepository( folder ))
    return [ { title: TITLES.site, findings: [ ...site, NO_REPOSITORY ] } ]

  const project = await readProject( folder )

  return [ { title: TITLES.site, findings: [ ...site, ...checkEnv( folder ) ] }, ...await checkServices( address, project, readSiteSettings( folder )) ]

}

// ---- [ GROUPS ]

const PAGES_RIGHT = 'The pages and their fields are in order'

async function checkServices( address: CheckOptions['address'], project: Project, settings: Settings ): Promise<CheckGroup[]> {

  const [ github, signIn, live ] = await Promise.all([
    checkGitHub( address.api, project, settings ),
    checkSignIn( address, settings ),
    checkLiveSite( project, settings )
  ])

  return [
    { title: TITLES.github, findings: github },
    { title: TITLES.signIn, findings: signIn },
    { title: TITLES.live, findings: live }
  ]

}

function checkEnv( folder: string ) {

  return isEnvIgnored( folder ) ? [] : [ wrong( 'Git doesn\'t ignore .env, so your keys could end up on GitHub. Add a line ".env" to .gitignore.' ) ]

}

async function checkSite( folder: string, modules: string[] ) {

  const [ major = 0, minor = 0 ] = process.versions.node.split( '.' ).map( Number )

  const absent = [ '@nuxt/content', 'nuxt-alchemy' ].filter( name => !modules.includes( name ))
  const found: Finding[] = []

  if ( major < NODE[0]! || ( major === NODE[0] && minor < NODE[1]! ))
    found.push( wrong( `Node ${process.versions.node} is too old. Use ${NODE.join( '.' )} or newer.` ))

  if ( absent.length )
    return [ ...found, missing( `${absent.join( ' and ' )} ${absent.length > 1 ? 'are' : 'is'} missing under \`modules\` in nuxt.config.ts.` ) ]

  const notices: string[] = []

  try {

    // Alchemy looks at the pages, their content and the languages itself when the site starts

    const nuxt = await loadNuxt({ cwd: folder, dev: false, ready: true, overrides: { _prepare: true, logLevel: 'silent', alchemyNotice: ( text: string ) => { notices.push( text ) } } as object })

    await nuxt.close()

  }
  catch ( error ) {

    return [ ...found, ...notices.map( notice ), wrong(( error as Error ).message.replace( /^\[alchemy\] /, '' )) ]

  }

  return [ ...found, ...notices.length ? notices.map( notice ) : [ right( PAGES_RIGHT ) ] ]

}

async function checkGitHub( api: string, project: Project, settings: Settings ) {

  const app = getAppKey( settings )

  // With drafts in a file, a site works without GitHub, but nothing can be published

  if ( !app ) {

    const finding = describeMissing( [ 'appId', 'privateKey' ], settings )

    return [ project.drafts === 'database' ? { ...finding, mark: '!' as const, text: `${finding.text} Until then, nothing can be published.` } : finding ]

  }

  if ( !project.isConfigured )
    return [ missing( 'nuxt.config.ts doesn\'t say where to publish.' ) ]

  const target = project as Target

  return await collect( async () => {

    const installation = await findInstallation({ api }, app, target.repository )

    if ( !installation )
      return [ missing( `The app isn't installed on ${target.repository}.` ) ]

    const notices = await inspectAccess({ api }, app, installation, target )

    return [ ...notices.map( notice ), right( `Alchemy can publish to the branch "${target.branch}" of ${target.repository}` ) ]

  })

}

async function checkSignIn( address: CheckOptions['address'], settings: Settings ) {

  const emails  = readEmails( settings.editors )
  const unusual = emails.filter( email => !isEmail( email ))

  const found = ( await Promise.all([ checkGitHubClient( address.api, settings ), checkGoogleClient( address.google, settings ) ])).flat()

  if ( !found.length )
    found.push( missing( 'There is no way to sign in yet.' ))

  if ( unusual.length )
    found.push( wrong( `${names.editors} has ${unusual.length === 1 ? 'an entry that isn\'t' : 'entries that aren\'t'} an email address. Separate them with commas.` ))
  else
    found.push( emails.length ? right( `${emails.length === 1 ? 'One person' : `${emails.length} people`} may edit` ) : describeMissing( [ 'editors' ], settings ))

  return found

}

/** @returns nothing when the site doesn't use it */

async function checkGitHubClient( api: string, settings: Settings ) {

  const app    = getAppKey( settings )
  const client = getClient( 'github', settings )

  if ( !client )
    return settings.githubId || settings.githubSecret ? [ describeMissing( [ 'githubId', 'githubSecret' ], settings ) ] : []

  return await collect( async () => {

    if ( !await isKnownAppClient({ api }, client ))
      return [ wrong( `GitHub doesn't accept the app's client id and secret. Copy both again to ${names.githubId} and ${names.githubSecret}.` ) ]

    // A key that is refused is said where publishing is checked

    const permissions = app && ( await findApp({ api }, app ).catch(() => undefined ))?.permissions

    if ( permissions && !permissions.email_addresses )
      return [ wrong( 'GitHub doesn\'t tell the app who signs in. Under "Account permissions" of the app, set "Email addresses" to "Read-only".' ) ]

    return [ right( 'GitHub knows the app' ) ]

  })

}

/** @returns nothing when the site doesn't use it */

async function checkGoogleClient( api: string, settings: Settings ) {

  const client = getClient( 'google', settings )

  if ( !client )
    return settings.googleId || settings.googleSecret ? [ describeMissing( [ 'googleId', 'googleSecret' ], settings ) ] : []

  return await collect( async () => [ await isKnownClient( api, client )
    ? right( 'Google knows the client' )
    : wrong( `Google doesn't accept the client's id and secret. Copy both again to ${names.googleId} and ${names.googleSecret}.` ) ] )

}

async function checkLiveSite({ loginPath }: Project, settings: Settings ) {

  if ( !settings.siteUrl )
    return [ describeMissing( [ 'siteUrl' ], settings ) ]

  const origin = readOrigin( settings.siteUrl )

  if ( !origin || !/^https?:/.test( settings.siteUrl ))
    return [ wrong( `${names.siteUrl} has to be the whole address of your site, such as https://example.com.` ) ]

  const callbacks = PROVIDERS.filter(({ id }) => getClient( id, settings )).map(({ id, text }): Finding => (
    { ...notice( `${text}. This can't be checked from here:\n    ${getCallback( id, origin )}` ), canWait: true, isReminder: true }
  ))

  if ( isOwnComputer( new URL( origin ).hostname ))
    return [ { ...notice( `${names.siteUrl} is the address of this computer. The live site needs its own.` ), canWait: true } ]

  const page = await readPage( origin + loginPath )

  if ( page === undefined )
    return [ { ...notice( `${origin} can't be reached yet` ), canWait: true }, ...callbacks ]

  if ( PROVIDERS.some(({ id }) => page.includes( `/api/_alchemy/${id}/login` )))
    return [ right( `Editors can sign in at ${origin}${loginPath}` ), ...callbacks ]

  return [ page.includes( 'Sign-in isn' )
    ? wrong( `${origin} doesn't have all its settings. Add those from .env at your host, then deploy again.` )
    : { ...notice( `${origin} doesn't have Alchemy yet. Deploy your site.` ), canWait: true }, ...callbacks ]

}

// ---- [ HELPERS ]

function describeMissing( keys: ( keyof Settings )[], settings: Settings ) {

  const absent = keys.filter( key => !settings[key] ).map( key => names[key] )

  return missing( `${absent.join( ' and ' )} ${absent.length > 1 ? 'are' : 'is'} missing in .env.` )

}

/** One thing that is wrong shouldn't keep the others from being checked. */

async function collect( look: () => Promise<Finding[]> ) {

  try {

    return await look()

  }
  catch ( error ) {

    if ( !( error instanceof Problem ))
      throw error

    return [ wrong( error.message ) ]

  }

}

/** @returns undefined when there is no site */

async function readPage( url: string ) {

  try {

    return await ( await fetch( url, { signal: AbortSignal.timeout( 15_000 ) })).text()

  }
  catch {

    return undefined

  }

}
