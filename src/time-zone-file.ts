import { join, dirname } from 'node:path'
import { readYaml, writeYamlField } from './runtime/server/utils/yaml'
import { TIME_ZONE_FIELD } from './runtime/config/time-zone'
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

import type { EditableCollection } from './runtime/types'

const COMMENT = '# Values for the whole site. They can be edited on the site, under Settings.\n'

/** Finds the content file of the settings, seen from the project. Only YAML can be filled in. */

export function findSettingsFile({ sources }: EditableCollection ) {

  const source = sources[0]

  return source && /^[^*{}[\]?!]+\.ya?ml$/.test( source.include ) ? join( source.folder, source.include ) : undefined

}

/** Tells whether the file says something about the time zone, also that there is none. */

export function hasTimeZoneValue( rootDir: string, file: string ) {

  const path = join( rootDir, file )

  return existsSync( path ) && readYaml( readFileSync( path, 'utf8' ))?.[TIME_ZONE_FIELD] !== undefined

}

/**
 * Writes the time zone into the settings, and creates their file when there is none. Everything else in the
 * file stays as it is.
 *
 * @returns whether that was possible
 */

export function writeTimeZone( rootDir: string, file: string, timeZone: string ) {

  const path   = join( rootDir, file )
  const source = existsSync( path ) ? readFileSync( path, 'utf8' ) : COMMENT
  const result = writeYamlField( source, [ TIME_ZONE_FIELD ], timeZone )

  if ( result === undefined )
    return false

  mkdirSync( dirname( path ), { recursive: true })
  writeFileSync( path, result )

  return true

}
