import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

export function readSettings( folder: string ) {

  return parseEnv( readText( folder ))

}

/** Adds settings to `.env`, in place of older ones. Everything else in it stays as it is. */

export function saveSettings( folder: string, settings: Record<string, string> ) {

  // A quote would end the value too early

  if ( Object.values( settings ).some( value => value.includes( '"' )))
    throw new Error( 'A setting can\'t have a double quote in it.' )

  const kept  = Object.keys( settings ).reduce( removeSetting, readText( folder ))
  const added = Object.entries( settings ).map(([ name, value ]) => `${name}="${value.trim().replaceAll( '\n', '\\n' )}"\n` ).join( '' )
  const file  = join( folder, '.env' )

  writeFileSync( file, kept && !kept.endsWith( '\n' ) ? `${kept}\n${added}` : kept + added, { mode: 0o600 })

  // The mode above only counts for a new file

  chmodSync( file, 0o600 )

}

function readText( folder: string ) {

  const file = join( folder, '.env' )

  return existsSync( file ) ? readFileSync( file, 'utf8' ) : ''

}

/** A key may have been written over several lines, between quotes. */

function removeSetting( text: string, name: string ) {

  return text.replace( new RegExp( `^(?:export )?${name}[ \\t]*=[ \\t]*(?:"[^"]*"|'[^']*'|[^\\n]*)[^\\n]*(?:\\n|$)`, 'gm' ), '' )

}
