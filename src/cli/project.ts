import { Problem } from './problem'
import { loadNuxtConfig } from '@nuxt/kit'
import { execFileSync } from 'node:child_process'

/** What the project already says about where it is published. */

export interface Project {
  branch:       string
  /** Where changes are kept until they are published. */
  drafts:       string
  /** Where the project is in its repository. Empty for the top folder. */
  folder:       string
  repository?:  string
  /** Where editors sign in. */
  loginPath:    string
  /** Names of the modules, without those that are written in another way than by name. */
  modules:      string[]
  /** Whether nuxt.config.ts names the repository. Otherwise it is a guess. */
  isConfigured: boolean
}

export async function readProject( folder: string ): Promise<Project> {

  if ( !isInRepository( folder ))
    throw new Problem( 'This folder isn\'t in a Git repository. If it is your site, create a repository on GitHub and push the site to it. Then run the command again.' )

  const { alchemy, modules } = await readConfig( folder )

  const github = alchemy?.github

  return {
    branch:       github?.branch ?? findBranch( folder ),
    drafts:       alchemy?.drafts ?? 'github',
    folder:       github?.folder ?? runGit( folder, 'rev-parse', '--show-prefix' ).replace( /\/$/, '' ),
    repository:   github?.repository || findRepository( folder ),
    loginPath:    alchemy?.loginPath ?? '/alchemy',
    modules:      getNames( modules ),
    isConfigured: Boolean( github?.repository )
  }

}

/** Reads which modules a project uses, which also works before it is kept with Git. */

export async function readModules( folder: string ) {

  return getNames(( await readConfig( folder )).modules )

}

/** Tells whether the project is kept with Git. */

export function isInRepository( folder: string ) {

  return runGit( folder, 'rev-parse', '--is-inside-work-tree' ) === 'true'

}

/** Tells whether Git leaves `.env` out, so that a key in it is never committed. */

export function isEnvIgnored( folder: string ) {

  return runGit( folder, 'check-ignore', '.env' ) === '.env'

}

function getNames( modules: unknown[] = []) {

  return modules.map( item => Array.isArray( item ) ? item[0] : item ).filter( item => typeof item === 'string' )

}

async function readConfig( folder: string ) {

  const config = await loadNuxtConfig({ cwd: folder }).catch(( error: Error ) => {
    throw new Problem( `nuxt.config.ts can't be read: ${error.message}` )
  })

  return config as { alchemy?: { drafts?: string, github?: { branch?: string, folder?: string, repository?: string }, loginPath?: string }, modules?: unknown[] }

}

/** Reads the address this project is pushed to. */

function findRepository( folder: string ) {

  return runGit( folder, 'remote', 'get-url', 'origin' ).match( /github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/ )?.[1]

}

/** Finds the main branch of the repository, or else the one that is open. */

function findBranch( folder: string ) {

  const main = runGit( folder, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD' ).replace( /^origin\//, '' )

  return main || runGit( folder, 'branch', '--show-current' ) || 'main'

}

/** @returns an empty text when Git has no answer */

function runGit( folder: string, ...values: string[] ) {

  try {

    return execFileSync( 'git', values, { cwd: folder, stdio: 'pipe' }).toString().trim()

  }
  catch {

    return ''

  }

}
