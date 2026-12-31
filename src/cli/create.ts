import { Problem } from './problem'
import { fileURLToPath } from 'node:url'
import { join, resolve, basename, relative } from 'node:path'
import { cpSync, existsSync, readdirSync, renameSync, readFileSync, writeFileSync } from 'node:fs'

// The built command is one folder higher than this file

const PACKAGE = [ '..', '../..' ].map( path => fileURLToPath( new URL( path, import.meta.url ))).find( folder => existsSync( join( folder, 'starter' )))

// What a site makes by itself, in case someone started it in the package's own folder

const MADE = /^(node_modules|\.nuxt|\.output|\.data)(\/|\\|$)/

export interface CreateOptions {
  say:    ( text: string ) => void
  /** Where the site goes, as it was typed. */
  name:   string | undefined
  /** Folder the command runs in. */
  folder: string
}

/** Copies the starter site into a new folder, or into this one when it is empty. */

export function createSite({ say, name, folder }: CreateOptions ) {

  if ( !name )
    throw new Problem( 'Name the folder of your new site, such as: npx nuxt-alchemy new my-site' )

  const target = resolve( folder, name )

  // A repository that was just made or cloned has nothing else in it

  if ( existsSync( target ) && readdirSync( target ).some( file => file !== '.git' ))
    throw new Problem( `"${name}" already exists and isn't empty. Choose another name.` )

  const source = join( PACKAGE!, 'starter' )

  cpSync( source, target, { recursive: true, filter: path => !MADE.test( relative( source, path )) })

  // npm leaves out files called .gitignore when it publishes a package

  renameSync( join( target, 'gitignore' ), join( target, '.gitignore' ))

  nameSite( target )

  say( `✓ Your site is in ${target}` )
  say( `\nStart it with:\n\n${target === folder ? '' : `  cd ${quote( name )}\n`}  npm install\n  npm run dev\n` )
  say( 'Then open the address it shows, move the mouse to the circle at the right edge, and press Edit.' )

}

/** Gives the site its name, and the version of Alchemy that this command came with. */

function nameSite( target: string ) {

  const file        = join( target, 'package.json' )
  const site        = JSON.parse( readFileSync( file, 'utf8' ))
  const { version } = JSON.parse( readFileSync( join( PACKAGE!, 'package.json' ), 'utf8' ))

  // npm only takes small letters, numbers and a few signs

  site.name = basename( target ).toLowerCase().replace( /[^a-z\d-]+/g, '-' ).replace( /^-+|-+$/g, '' ) || 'my-site'

  site.dependencies['nuxt-alchemy'] = `^${version}`

  writeFileSync( file, `${JSON.stringify( site, null, 2 )}\n` )

}

function quote( name: string ) {

  return /^[\w./-]+$/.test( name ) ? name : `"${name}"`

}
