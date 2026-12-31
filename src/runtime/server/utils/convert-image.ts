import { createHash } from 'node:crypto'
import { SHARE_SIZE } from '../../shared/seo'
import { createError } from 'h3'

import type { Sharp } from 'sharp'
import type { Crop, ImageEdit } from '../../shared/image-edits'

/** An upload in the form in which it is stored and shown. */

export interface ConvertedImage {
  data:   Buffer
  name:   string
  width:  number
  height: number
}

/** Sharp on large screens, and still quick to load. */

const MAX_SIDE   = 2400
const QUALITY    = 82

/** Smaller ones look blurred in a shared link. */

const MIN_SHARE_WIDTH = 600

/** More than any phone makes, and little enough to unpack in memory. */

const MAX_PIXELS = 120_000_000

/**
 * Makes a new image from an upload. Nothing of the original file stays, such as where a photo was taken.
 *
 * @param isForSharing Whether it is for shared links. Not every app shows a WebP there, or a picture of another shape.
 * @param edit What an editor changed in it
 * @returns the image, named after what is in it
 */

export async function convertImage( input: Buffer, isForSharing = false, edit?: ImageEdit ): Promise<ConvertedImage> {

  if ( !isSupported( input ))
    throw createError({ statusCode: 415, message: 'Use a JPEG, PNG or WebP image.' })

  // Loaded only when someone uploads, as it is large

  const { default: sharp } = await import( 'sharp' )

  try {

    const source = sharp( input, { failOn: 'error', limitInputPixels: MAX_PIXELS })

    const { pages = 1, autoOrient } = await source.metadata()

    if ( pages > 1 )
      throw createError({ statusCode: 415, message: 'Moving images can\'t be used. Choose a still one.' })

    const { width: ownWidth, picture } = edit ? await applyEdit( source, edit, autoOrient ) : { width: autoOrient.width, picture: source.autoOrient() }

    if ( isForSharing && ownWidth < MIN_SHARE_WIDTH )
      throw createError({ statusCode: 422, message: `This picture is too small. Use one that is at least ${MIN_SHARE_WIDTH} pixels wide.` })

    // For sharing, the part that stands out most is kept, and what is transparent becomes white

    const resized = isForSharing
      ? picture.resize({ ...SHARE_SIZE, fit: 'cover', position: 'attention' }).flatten({ background: '#fff' }).jpeg({ quality: QUALITY, mozjpeg: true })
      : picture.resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true }).webp({ quality: QUALITY })

    const { data, info } = await resized.toBuffer({ resolveWithObject: true })

    const { width, height } = info
    const hash = createHash( 'sha256' ).update( data ).digest( 'hex' ).slice( 0, 16 )

    return { data, width, height, name: `${hash}-${width}x${height}.${isForSharing ? 'jpg' : 'webp'}` }

  }
  catch ( error ) {

    if (( error as { statusCode?: number }).statusCode )
      throw error

    throw createError({ statusCode: 422, message: 'This image is damaged or too large. Try another one.' })

  }

}

/** Changes a picture as an editor asked for. The part that stays is cut out first, so the rest has less to do. */

async function applyEdit( source: Sharp, { crop, light, turns, isMirrored }: ImageEdit, size: { width: number, height: number }) {

  const { default: sharp } = await import( 'sharp' )

  const { x, y, width, height } = findSourceCrop( crop, turns, isMirrored )

  const left = Math.min( Math.round( x * size.width ), size.width - 1 )
  const top  = Math.min( Math.round( y * size.height ), size.height - 1 )

  const area = {
    left,
    top,
    width:  Math.max( 1, Math.min( Math.round( width * size.width ), size.width - left )),
    height: Math.max( 1, Math.min( Math.round( height * size.height ), size.height - top ))
  }

  const { data, info } = await source
    .autoOrient()
    .extract( area )
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true })

  const picture = sharp( data, { raw: { width: info.width, height: info.height, channels: info.channels } })

  // Sharp mirrors before it turns. On its side, left and right are then above and below.

  if ( isMirrored && turns % 2 )
    picture.flip()
  else if ( isMirrored )
    picture.flop()

  if ( turns )
    picture.rotate( turns * 90 )

  if ( light !== 100 )
    picture.linear( light / 100, 0 )

  return { width: turns % 2 ? area.height : area.width, picture }

}

/** Finds a part of the changed picture in the one it was made from. */

function findSourceCrop( crop: Crop, turns: number, isMirrored: boolean ) {

  let part = isMirrored ? { ...crop, x: 1 - crop.x - crop.width } : crop

  for ( let turn = 0; turn < turns; turn++ )
    part = { x: part.y, y: 1 - part.x - part.width, width: part.height, height: part.width }

  // Rounding can end up just outside

  return { ...part, x: Math.max( 0, part.x ), y: Math.max( 0, part.y ) }

}

/** Looks at the first bytes. The name of a file and what a browser says about it can be wrong. */

function isSupported( input: Buffer ) {

  const isJpeg = input.subarray( 0, 3 ).equals( Buffer.from([ 0xFF, 0xD8, 0xFF ]))
  const isPng  = input.subarray( 0, 8 ).equals( Buffer.from([ 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A ]))
  const isWebp = input.toString( 'latin1', 0, 4 ) === 'RIFF' && input.toString( 'latin1', 8, 12 ) === 'WEBP'

  return isJpeg || isPng || isWebp

}
