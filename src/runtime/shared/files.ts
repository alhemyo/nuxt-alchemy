import { getUploadName } from './images'

/** Files that editors can offer as a download, and what a browser is told about them. */

export const FILE_TYPES = {
  pdf:  'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
}

export type FileType = keyof typeof FILE_TYPES

/** Uploaded files have a folder of their own, so visitors get them with a clean name: `/files/0f3a…/price-list.pdf`. */

const UPLOADED = /\/([0-9a-f]{16}\/[a-z0-9-]+\.(?:pdf|docx|xlsx|pptx))$/

/** @returns the folder and name of an uploaded file, which it is stored under */

export function getUploadedFile( path: string ) {

  return path.match( UPLOADED )?.[1]

}

/** @returns what an upload is stored under, a picture or another file */

export function getStoredName( path: string ) {

  return getUploadName( path ) ?? getUploadedFile( path )

}

/** Tells the name of another file from the one of a picture, which has no folder. */

export function isFileName( name: string ) {

  return name.includes( '/' )

}

/** Says in a message what something stored under a name is. */

export function getUploadWord( name: string ) {

  return isFileName( name ) ? 'file' : 'picture'

}

/** Reads the name that visitors see: `price-list.pdf`. */

export function getFileName( path: string ) {

  return path.split( '/' ).at( -1 ) || path

}

export function getFileType( path: string ) {

  return FILE_TYPES[path.split( '.' ).at( -1 ) as FileType]

}
