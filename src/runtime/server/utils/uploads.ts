import { posix } from 'node:path'
import { getStore } from './store'
import { createError } from 'h3'
import { images, downloads } from '#alchemy/images'
import { isFileName, getStoredName, getUploadWord } from '../../shared/files'
import { getDownloadPath, isKnownDownload } from './downloads'
import { isKnownImage, getImagePath } from './images'

import type { FieldKind } from '../../types'

/** What pictures and other files have in common, once they are uploaded. */

const UPLOADS = /\/[\w/-]+\/[0-9a-f]{16}(?:-\d+x\d+\.(?:webp|jpg)|\/[a-z0-9-]+\.(?:pdf|docx|xlsx|pptx))/g

/** @returns the address of an upload */

export function getUploadPath( name: string ) {

  return isFileName( name ) ? getDownloadPath( name ) : getImagePath( name )

}

/** @returns where the file of an upload is, seen from the project */

export function getUploadFile( name: string ) {

  return posix.join( isFileName( name ) ? downloads.folder : images.folder, name )

}

/** Tells whether the site has an image or file, or an editor uploaded it. */

export function isKnown( path: string ) {

  return isKnownImage( path ) || isKnownDownload( path )

}

/** Refuses a value that is neither uploaded nor part of the project, such as an image on another website. */

export function assertKnownUpload( kind: FieldKind, value: unknown ) {

  if ( value === null )
    return

  if ( kind === 'image' && !isKnownImage( String( value )))
    throw createError({ statusCode: 422, message: 'Choose an image from the gallery, or upload one.' })

  if ( kind === 'file' && !isKnownDownload( String( value )))
    throw createError({ statusCode: 422, message: 'Choose a file from your computer.' })

}

/** Finds the uploads that content would bring back, but that were deleted since. */

export function findMissingUploads( next: unknown, current: unknown ) {

  const text = JSON.stringify( current ) ?? ''
  const back = ( JSON.stringify( next ) ?? '' ).match( UPLOADS ) ?? []

  return back.filter( path => !text.includes( path ) && !isKnown( path ))

}

/** Refuses to bring back content with an upload that was deleted since. */

export function assertUploadsRemain( next: unknown, current: unknown ) {

  const [ missing ] = findMissingUploads( next, current )

  if ( missing )
    throw createLostError( getStoredName( missing )! )

}

export function createLostError( name: string ) {

  return createError({ statusCode: 409, message: `The ${getUploadWord( name )} was deleted, so this can't be undone.` })

}

/** Finds the names of uploads that published values have for the first time. */

export function findNewUploads( values: unknown[] ) {

  const text = JSON.stringify( values )
  const { uploads } = getStore()

  return uploads.list().filter( upload => !upload.version && text.includes( getUploadPath( upload.name ))).map( upload => upload.name )

}
