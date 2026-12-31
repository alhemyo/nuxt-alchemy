import { ref } from 'vue'
import { SHARE_SIZE } from '../shared/seo'
import { shrinkImage } from './shrink'
import { getEditQuery } from '../shared/image-edits'
import { explainUpload } from './upload-problems'
import { getImageSize, getImageAddress } from '../shared/images'

import type { ImageEdit } from '../shared/image-edits'
import type { GalleryImage } from '../types'

const MAX_MEGABYTES = 20

/** Kinds of files an owner can choose. A phone turns its own format into one of these. */

export const IMAGE_TYPES = [ 'image/jpeg', 'image/png', 'image/webp' ]

/** The folder the site is in. Set when the editor starts. */

export const baseUrl = ref( '/' )

/** Finds where the browser gets an image from. */

export function getAddress( path: string ) {

  return getImageAddress( path, baseUrl.value )

}

export async function loadGallery() {

  return await $fetch<GalleryImage[]>( '/api/_alchemy/images' )

}

/**
 * Sends an image to the server, which checks, converts and stores it. A large one is made smaller first.
 *
 * @param isForSharing Whether it is for shared links, which show every picture in the same size
 * @param edit What to change in it first
 * @returns its path, for a field or a text
 * @throws {Error} with a message for the editor
 */

export async function uploadImage( file: Blob, isForSharing = false, edit?: ImageEdit ) {

  const image = await shrinkImage( file, Boolean( edit ))

  if ( image.size > MAX_MEGABYTES * 1024 * 1024 )
    throw new Error( `This image is too large. Use one with at most ${MAX_MEGABYTES} MB.` )

  try {

    const { path } = await $fetch<{ path: string }>( '/api/_alchemy/image', { method: 'POST', body: image, query: { for: isForSharing ? 'sharing' : undefined, ...edit && getEditQuery( edit ) }, headers: { 'content-type': image.type || 'application/octet-stream' } })

    return path

  }
  catch ( error ) {

    throw new Error( explainUpload( error, 'image' ), { cause: error })

  }

}

/**
 * Loads a picture of the site, to make another one from it.
 *
 * @throws {Error} with a message for the editor
 */

export async function readImage( path: string ) {

  try {

    const file = await $fetch<Blob>( getAddress( path ), { responseType: 'blob' })

    return IMAGE_TYPES.includes( file.type ) ? file : await drawImage( path )

  }
  catch ( error ) {

    throw new Error( 'Could not use this picture. Try another one.', { cause: error })

  }

}

/** Draws a picture of another kind, such as a logo, whole and in the middle. The server doesn't take those. */

async function drawImage( path: string ) {

  const { width, height } = SHARE_SIZE

  const image  = new Image()
  const canvas = Object.assign( document.createElement( 'canvas' ), { width, height })
  const pen    = canvas.getContext( '2d' )!

  image.src = getAddress( path )

  await image.decode()

  // Without a size of its own, it fills the space

  const scale = image.naturalWidth ? Math.min( width / image.naturalWidth, height / image.naturalHeight ) : 1
  const wide  = ( image.naturalWidth || width ) * scale
  const high  = ( image.naturalHeight || height ) * scale

  pen.fillStyle = '#fff'
  pen.fillRect( 0, 0, width, height )
  pen.drawImage( image, ( width - wide ) / 2, ( height - high ) / 2, wide, high )

  return await new Promise<Blob>(( done, fail ) => canvas.toBlob( blob => blob ? done( blob ) : fail( new Error( 'Nothing was drawn.' ))))

}

/** Finds the images among files that were pasted or dropped. */

export function findImages( files: FileList | undefined ) {

  return [ ...files ?? [] ].filter( file => IMAGE_TYPES.includes( file.type ))

}

/** Tells whether a picture can be cropped here: one of this site, and not a drawing or a moving one. */

export function canCrop( path: string ) {

  return /^\/(?!\/).*\.(jpe?g|png|webp)$/i.test( path )

}

/** Names an image in words. An upload has no name of its own. */

export function describeImage( path: string ) {

  const size = getImageSize( path )

  return size ? `Uploaded image, ${size.width} × ${size.height}` : path.split( '/' ).at( -1 ) ?? path

}
