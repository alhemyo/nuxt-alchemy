/** The part of a picture that stays. Every number is a share of the picture, from 0 to 1. */

export interface Crop {
  x:      number
  y:      number
  width:  number
  height: number
}

/** What an editor changed in a picture, in this order: turned, mirrored, and then cropped. */

export interface ImageEdit {
  crop:       Crop
  /** In percent. */
  light:      number
  /** Quarter turns to the right. */
  turns:      number
  isMirrored: boolean
}

export const LIGHT = { min: 60, max: 140 }

/** Rounding must not make a good crop a wrong one. */

const TOLERANCE = 0.001

export function createEdit(): ImageEdit {

  return { crop: { x: 0, y: 0, width: 1, height: 1 }, light: 100, turns: 0, isMirrored: false }

}

/** Writes an edit into the address of an upload, whose body is the picture itself. */

export function getEditQuery({ crop, light, turns, isMirrored }: ImageEdit ) {

  return { crop: [ crop.x, crop.y, crop.width, crop.height ].map( share => share.toFixed( 5 )).join(), light, turns, mirrored: isMirrored ? 1 : undefined }

}

/**
 * Reads what `getEditQuery` wrote.
 *
 * @returns undefined when it isn't a possible edit
 */

export function readEditQuery( query: Record<string, unknown> ): ImageEdit | undefined {

  const shares = String( query.crop ).split( ',' ).map( Number )
  const light  = Number( query.light )
  const turns  = Number( query.turns )

  const [ x = -1, y = -1, width = 0, height = 0 ] = shares

  const isInside = x >= 0 && y >= 0 && width > 0 && height > 0 && x + width <= 1 + TOLERANCE && y + height <= 1 + TOLERANCE

  if ( shares.length !== 4 || !isInside || ![ 0, 1, 2, 3 ].includes( turns ) || !( light >= LIGHT.min && light <= LIGHT.max ))
    return

  return { crop: { x, y, width, height }, light, turns, isMirrored: query.mirrored !== undefined }

}
