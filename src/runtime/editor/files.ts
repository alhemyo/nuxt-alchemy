import { explainUpload } from './upload-problems'

import type { GalleryImage } from '../types'

const MAX_MEGABYTES = 20

/** Kinds of files the browser offers to choose. The server looks into them. */

export const ACCEPTED_FILES = '.pdf,.docx,.xlsx,.pptx'

/** Lists the files of the site, and those that aren't published yet. */

export async function loadFiles() {

  return await $fetch<GalleryImage[]>( '/api/_alchemy/files' )

}

/**
 * Sends a file for visitors to download to the server, which checks and stores it.
 *
 * @returns its path, for a field
 * @throws {Error} with a message for the editor
 */

export async function uploadFile( file: File ) {

  if ( file.size > MAX_MEGABYTES * 1024 * 1024 )
    throw new Error( `This file is too large. Use one with at most ${MAX_MEGABYTES} MB.` )

  try {

    const { path } = await $fetch<{ path: string }>( '/api/_alchemy/file', { method: 'POST', body: file, query: { name: file.name }, headers: { 'content-type': 'application/octet-stream' } })

    return path

  }
  catch ( error ) {

    throw new Error( explainUpload( error, 'file' ), { cause: error })

  }

}
