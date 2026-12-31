import { hasOwnSeo } from './runtime/server/utils/page-seo'
import { join, dirname } from 'node:path'
import { mkdirSync, existsSync, writeFileSync } from 'node:fs'

import type { EditableCollection } from './runtime/types'

/**
 * Creates the content file of pages that have none yet, so they can be edited. A translation gets its file
 * with its first text.
 *
 * @returns the files that were created, seen from the project
 */

export function createPageFiles( rootDir: string, collections: EditableCollection[] ) {

  const files = collections
    .filter( item => hasOwnSeo( item ) && !item.main )
    .flatMap( item => item.sources.slice( 0, 1 ))
    .filter( source => /^[^*{}[\]?!]+\.ya?ml$/.test( source.include ))
    .map( source => join( source.folder, source.include ))
    .filter( file => !existsSync( join( rootDir, file )))

  for ( const file of files ) {

    mkdirSync( dirname( join( rootDir, file )), { recursive: true })
    writeFileSync( join( rootDir, file ), '# Texts of this page. They can be edited on the site.\n' )

  }

  return files

}
