import { createHash } from 'node:crypto'
import { suggestSlug } from '../../shared/addresses'
import { createError } from 'h3'

import type { FileType } from '../../shared/files'

/** A file as it is stored, named after its content and what the editor called it. */

export interface CheckedFile {
  data: Buffer
  name: string
}

/** Each of these is a ZIP archive with a folder of its own. */

const FOLDERS: [ folder: string, type: FileType ][] = [[ 'word/', 'docx' ], [ 'xl/', 'xlsx' ], [ 'ppt/', 'pptx' ]]

/**
 * Checks an uploaded file by what is in it. Its name only becomes the name visitors get.
 *
 * Unlike a picture, the file stays as it is, also what it says about its author.
 */

export function checkFile( data: Buffer, givenName: string ): CheckedFile {

  const type = findType( data )
  const hash = createHash( 'sha256' ).update( data ).digest( 'hex' ).slice( 0, 16 )
  const slug = suggestSlug( givenName.replace( /\.[^.]*$/, '' )) || 'file'

  return { data, name: `${hash}/${slug}.${type}` }

}

function findType( data: Buffer ): FileType {

  if ( data.toString( 'latin1', 0, 5 ) === '%PDF-' )
    return 'pdf'

  // Older formats, and newer ones with a password, share this beginning

  if ( data.subarray( 0, 8 ).equals( Buffer.from([ 0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1 ])))
    throw createError({ statusCode: 415, message: 'This file is in an old format or has a password. Save it as DOCX, XLSX or PPTX, without one.' })

  const isOffice = data.toString( 'latin1', 0, 4 ) === 'PK\x03\x04' && data.includes( '[Content_Types].xml' )
  const type     = isOffice ? FOLDERS.find(([ folder ]) => data.includes( folder ))?.[1] : undefined

  if ( !type )
    throw createError({ statusCode: 415, message: 'Use a PDF, DOCX, XLSX or PPTX file.' })

  if ( data.includes( 'vbaProject.bin' ))
    throw createError({ statusCode: 415, message: 'This file has macros in it, which can be harmful. Save it without them.' })

  return type

}
