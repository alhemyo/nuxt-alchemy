/** Uploaded images carry their size in their name: `/images/0f3a…-1600x900.webp`. Those for shared links are JPEGs. */

const UPLOADED = /\/([0-9a-f]{16}-(\d+)x(\d+)\.(webp|jpg))$/

/**
 * Reads the size of an uploaded image from its address, so a page can keep the space free for it.
 *
 * @returns undefined for an image a developer added
 */

export function getImageSize( source: string ) {

  const match = source.match( UPLOADED )

  return match ? { width: Number( match[2] ), height: Number( match[3] ) } : undefined

}

/** @returns the file name of an uploaded image */

export function getUploadName( path: string ) {

  return path.match( UPLOADED )?.[1]

}

/** Tells whether an uploaded image was made for shared links. */

export function isShareImage( path: string ) {

  return path.match( UPLOADED )?.[4] === 'jpg'

}

/** Allows images of this site and of other websites, and nothing a browser could run. */

export function isImageSource( source: unknown ): source is string {

  return typeof source === 'string' && /^(https?:\/\/|\/(?!\/))/i.test( source ) && !/[\s\p{Cc}<>"\\]/u.test( source )

}

/** Adds the folder the site is in. Content doesn't know about it. */

export function getImageAddress( source: string, baseUrl: string ) {

  const isLocal = source.startsWith( '/' ) && !source.startsWith( '//' )

  return isLocal && !source.startsWith( baseUrl ) ? `${baseUrl.replace( /\/$/, '' )}${source}` : source

}
