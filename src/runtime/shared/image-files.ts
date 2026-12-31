import { join } from 'node:path'
import { readdirSync, readFileSync } from 'node:fs'

const IMAGE = /\.(avif|gif|jpe?g|png|svg|webp)$/i

const DOWNLOAD = /\.(pdf|docx|xlsx|pptx)$/i

/** Everything a developer writes. Other files can't name an upload. */

const TEXT_FILE = /\.(?:[cm]?[jt]sx?|vue|mdc?|ya?ml|json5?|csv|css|s[ac]ss|less|html)$/i

/** Folders of packages, builds and tools. */

const IGNORED = /^(?:\.|node_modules$|dist$)/

const UPLOADS = /[0-9a-f]{16}(?:-\d+x\d+\.(?:webp|jpg)|\/[a-z0-9-]+\.(?:pdf|docx|xlsx|pptx))/g

/** Lists the images in the project's public folder by their address, such as `/brand/logo.png`. */

export function findImageFiles( folder: string ) {

  return findPublicFiles( folder, IMAGE )

}

/** Lists what visitors can download from the public folder, such as `/price-list.pdf`. */

export function findDownloads( folder: string ) {

  return findPublicFiles( folder, DOWNLOAD )

}

function findPublicFiles( folder: string, pattern: RegExp ) {

  try {

    return readdirSync( folder, { recursive: true, encoding: 'utf8' })
      .map( name => `/${name.replaceAll( '\\', '/' )}` )
      .filter( path => pattern.test( path ) && !path.includes( '/.' ))
      .sort()

  }
  catch {

    // A project doesn't need a public folder

    return []

  }

}

/**
 * Lists the uploaded images and files that the files of a project name, wherever they are.
 *
 * @param isSkipped Gets the path of a file
 */

export function findNamedImages( folder: string, isSkipped: ( file: string ) => boolean = () => false ): string[] {

  const names = readdirSync( folder, { withFileTypes: true }).flatMap( entry => {

    const path = join( folder, entry.name )

    if ( entry.isDirectory())
      return IGNORED.test( entry.name ) ? [] : findNamedImages( path, isSkipped )

    return entry.isFile() && TEXT_FILE.test( entry.name ) && !isSkipped( path ) ? readFileSync( path, 'utf8' ).match( UPLOADS ) ?? [] : []

  })

  return [ ...new Set( names ) ]

}
