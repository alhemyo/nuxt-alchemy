import { SHARE_SIZE } from '../shared/seo'
import { createEdit } from '../shared/image-edits'

import type { Crop, ImageEdit } from '../shared/image-edits'

interface Size {
  width:  number
  height: number
}

export type Shape = 'free' | 'original' | 'square' | 'wide' | 'tall' | 'shared'

/** Corners of the frame: `n` for the top, `w` for the left. */

export type Corner = 'nw' | 'ne' | 'sw' | 'se'

export const SHAPES: { name: string, value: Shape }[] = [
  { name: 'Free',     value: 'free' },
  { name: 'Original', value: 'original' },
  { name: 'Square',   value: 'square' },
  { name: 'Wide',     value: 'wide' },
  { name: 'Tall',     value: 'tall' }
]

/** Width of a shape, for a height of 1. */

const RATIOS: Partial<Record<Shape, number>> = {
  square: 1,
  wide:   16 / 9,
  tall:   4 / 5,
  shared: SHARE_SIZE.width / SHARE_SIZE.height
}

/** Smaller frames would be hard to grab, and leave little of the picture. */

const MIN_SHARE = 0.1

/** @returns undefined when any shape will do */

function getRatio( shape: Shape, size: Size ) {

  return shape === 'original' ? size.width / size.height : RATIOS[shape]

}

function clamp( value: number, min: number, max: number ) {

  return Math.max( min, Math.min( value, max ))

}

/** Finds the size of a picture after it was turned. */

export function getTurnedSize({ width, height }: Size, turns: number ) {

  return turns % 2 ? { width: height, height: width } : { width, height }

}

/** Finds the largest frame of a shape, in the middle of the picture. */

export function fitShape( shape: Shape, size: Size ): Crop {

  const ratio = getRatio( shape, size )

  if ( !ratio )
    return createEdit().crop

  const width  = Math.min( 1, size.height * ratio / size.width )
  const height = Math.min( 1, size.width / ratio / size.height )

  return { x: ( 1 - width ) / 2, y: ( 1 - height ) / 2, width, height }

}

export function moveCrop( crop: Crop, x: number, y: number ): Crop {

  return { ...crop, x: clamp( crop.x + x, 0, 1 - crop.width ), y: clamp( crop.y + y, 0, 1 - crop.height ) }

}

/** Moves one corner. The opposite one stays where it is, and so does the shape. */

export function resizeCrop( crop: Crop, corner: Corner, x: number, y: number, shape: Shape, size: Size ): Crop {

  const isLeft = corner.includes( 'w' )
  const isTop  = corner.includes( 'n' )
  const right  = crop.x + crop.width
  const bottom = crop.y + crop.height
  const ratio  = getRatio( shape, size )

  const maxWidth  = isLeft ? right : 1 - crop.x
  const maxHeight = isTop ? bottom : 1 - crop.y

  let width  = clamp( crop.width + ( isLeft ? -x : x ), MIN_SHARE, maxWidth )
  let height = clamp( crop.height + ( isTop ? -y : y ), MIN_SHARE, maxHeight )

  if ( ratio ) {

    // Shares of the width and of the height are different lengths

    const slope = size.width / ( ratio * size.height )

    width  = Math.min( Math.max( width, MIN_SHARE / slope ), maxWidth, maxHeight / slope )
    height = width * slope

  }

  return { x: isLeft ? right - width : crop.x, y: isTop ? bottom - height : crop.y, width, height }

}

/**
 * Turns a picture to the right. A free frame turns with it, and any other keeps its shape.
 *
 * @param size The size of the picture before its turns
 */

export function turnEdit( edit: ImageEdit, shape: Shape, size: Size ): ImageEdit {

  const { x, y, width, height } = edit.crop

  // A mirrored picture is turned first, so on the screen it would go to the left

  const turns = ( edit.turns + ( edit.isMirrored ? 3 : 1 )) % 4
  const crop  = shape === 'free' ? { x: 1 - y - height, y: x, width: height, height: width } : fitShape( shape, getTurnedSize( size, turns ))

  return { ...edit, crop, turns }

}

export function mirrorEdit( edit: ImageEdit ): ImageEdit {

  return { ...edit, crop: { ...edit.crop, x: 1 - edit.crop.x - edit.crop.width }, isMirrored: !edit.isMirrored }

}

/** Tells whether an edit makes another picture. */

export function isEdited({ crop, light, turns, isMirrored }: ImageEdit ) {

  return turns > 0 || isMirrored || light !== 100 || crop.width < 0.999 || crop.height < 0.999

}
