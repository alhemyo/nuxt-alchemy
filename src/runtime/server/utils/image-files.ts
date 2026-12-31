import { join, dirname } from 'node:path'
import { images } from '#alchemy/images'
import { createError } from 'h3'
import { isImageNamed } from './image-state'
import { getUploadPath } from './uploads'
import { isFileName, getUploadWord } from '../../shared/files'
import { findNamedImages } from '../../shared/image-files'
import { rm, mkdir, rmdir, writeFile } from 'node:fs/promises'

/** Writes an upload into the project's public folder. The name is made on the server, never by a browser. */

export async function saveUpload({ name, data }: { name: string, data: Uint8Array }) {

  const file = join( images.publicFolder, getUploadPath( name ))

  await mkdir( dirname( file ), { recursive: true })
  await writeFile( file, data )

}

/** Deletes an upload from the public folder, unless a file or a draft of the project names it. */

export async function deleteUploadFile( name: string ) {

  if ( isImageNamed( name ) || findNamedImages( images.project ).includes( name ))
    throw createError({ statusCode: 409, message: `This ${getUploadWord( name )} is used on the site.` })

  const file = join( images.publicFolder, getUploadPath( name ))

  await rm( file, { force: true })

  // Its own folder goes too, unless the same file is there under another name

  if ( isFileName( name ))
    await rmdir( dirname( file )).catch(() => undefined )

}
