import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { loadNuxtConfig } from '@nuxt/kit'
import { rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

import type { Target } from './github'

const FILES = [ 'nuxt.config.ts', 'nuxt.config.js', 'nuxt.config.mjs' ]

/** What to add to the config, for someone who does it by hand. */

export function describeConfig({ github, modules }: ConfigChange ) {

  const lines = [
    ...modules.length ? [ `  modules: [ ${modules.map( quote ).join( ', ' )} ],` ] : [],
    ...github ? [ `  alchemy: {\n    ${describeGitHub( github )}\n  }` ] : []
  ]

  return lines.join( '\n\n' )

}

export interface ConfigChange {
  github?: Target
  /** Modules that are still missing. */
  modules: string[]
}

/**
 * Adds Alchemy to the project's config. Everything else in the file stays as it is.
 *
 * @returns the name of the file, or undefined when it is written in a way that is better changed by hand
 */

export async function changeConfig( folder: string, change: ConfigChange ) {

  const name = FILES.find( file => existsSync( join( folder, file )))

  if ( !name )
    return undefined

  const text = addToConfig( readFileSync( join( folder, name ), 'utf8' ), change )

  if ( !text || !await isRight( folder, name, text, change ))
    return undefined

  writeFileSync( join( folder, name ), text )

  return name

}

/** @returns undefined when the config is written in an unusual way */

export function addToConfig( text: string, { github, modules }: ConfigChange ) {

  const start = text.match( /export\s+default\s+defineNuxtConfig\(\s*\{/ )

  if ( !start )
    return undefined

  const config = start.index! + start[0].length - 1

  let result = text

  if ( github ) {

    const alchemy = findValue( result, config, 'alchemy' )

    if ( alchemy === undefined )
      result = insert( result, config, `alchemy: {\n    ${describeGitHub( github )}\n  }`, '  ' )
    else if ( result[alchemy] === '{' && findValue( result, alchemy, 'github' ) === undefined )
      result = insert( result, alchemy, describeGitHub( github ), '    ' )
    else
      return undefined

  }

  if ( modules.length ) {

    const list = findValue( result, config, 'modules' )
    const end  = list === undefined ? undefined : findEnd( result, list )

    if ( list === undefined )
      result = insert( result, config, `modules: [ ${modules.map( quote ).join( ', ' )} ]`, '  ' )
    else if ( result[list] === '[' && end )
      result = append( result, list, end, modules.map( quote ))
    else
      return undefined

  }

  return result

}

/** Loads the new config from a file next to the real one, which stays untouched until this worked. */

async function isRight( folder: string, name: string, text: string, { github, modules }: ConfigChange ) {

  const trial = `nuxt.config.${randomUUID()}`
  const file  = join( folder, name.replace( 'nuxt.config', trial ))

  try {

    writeFileSync( file, text )

    const config = await loadNuxtConfig({ cwd: folder, configFile: trial }) as { alchemy?: { github?: Partial<Target> }, modules?: unknown[] }

    return modules.every( item => config.modules?.includes( item )) && ( !github || config.alchemy?.github?.repository === github.repository )

  }
  catch {

    return false

  }
  finally {

    rmSync( file, { force: true })

  }

}

// ---- [ TEXT ]

function describeGitHub({ branch, folder, repository }: Target ) {

  return `github: { repository: ${quote( repository )}, branch: ${quote( branch )}${folder ? `, folder: ${quote( folder )}` : ''} }`

}

function quote( text: string ) {

  return `'${text.replaceAll( '\\', '\\\\' ).replaceAll( '\'', '\\\'' )}'`

}

/** Puts a property first in an object, on a line of its own unless the object is on one line. */

function insert( text: string, open: number, property: string, indent: string ) {

  const rest    = text.slice( open + 1 )
  const isEmpty = /^\s*\}/.test( rest )
  const before  = text.slice( 0, open + 1 )

  if ( isEmpty )
    return `${before}\n${indent}${property}\n${indent.slice( 2 )}${rest.trimStart()}`

  return /^[ \t]*\r?\n/.test( rest ) ? `${before}\n${indent}${property},${rest}` : `${before} ${property},${rest}`

}

/** Puts items last in a list. */

function append( text: string, open: number, end: number, items: string[] ) {

  const list    = text.slice( open + 1, end )
  const content = list.trimEnd()
  const space   = list.slice( content.length )

  if ( !content )
    return `${text.slice( 0, open )}[ ${items.join( ', ' )} ]${text.slice( end + 1 )}`

  // The last line may be a comment, which would take in what comes after it

  if ( /\/\/[^\n]*$/.test( content ) || content.endsWith( '*/' ))
    return text

  const indent = content.match( /\n([ \t]*)[^\n]*$/ )?.[1]
  const added  = items.map( item => indent === undefined ? ` ${item}` : `\n${indent}${item}` ).join( ',' )

  return `${text.slice( 0, open + 1 )}${content.replace( /,$/, '' )},${added}${space}${text.slice( end )}`

}

/** Finds where the value of a property starts, only in the object itself. */

function findValue( text: string, open: number, name: string ) {

  const property = new RegExp( `(?:${name}|'${name}'|"${name}")\\s*:\\s*`, 'y' )

  let value: number | undefined

  walk( text, open, ( index, depth ) => {

    property.lastIndex = index

    if ( value === undefined && depth === 1 && /[\s,{/]/.test( text[index - 1]! ) && property.test( text ))
      value = property.lastIndex

  })

  return value

}

/** Finds the bracket that closes the one at this place. */

function findEnd( text: string, open: number ) {

  return walk( text, open, () => {})

}

/** Goes through code up to the bracket that closes the first one, past texts and comments. */

function walk( text: string, open: number, visit: ( index: number, depth: number ) => void ) {

  const skipped = /'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`|\/\/[^\n]*|\/\*[\s\S]*?\*\//y

  let depth = 0

  for ( let index = open; index < text.length; index++ ) {

    visit( index, depth )

    skipped.lastIndex = index

    if ( skipped.test( text )) {

      index = skipped.lastIndex - 1

      continue

    }

    if ( '{[('.includes( text[index]! ))
      depth++

    if ( '}])'.includes( text[index]! ) && --depth === 0 )
      return index

  }

  return undefined

}
