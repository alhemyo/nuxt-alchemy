import sharp from 'sharp'

import { createEdit, getEditQuery, readEditQuery } from '../../src/runtime/shared/image-edits'
import { convertImage } from '../../src/runtime/server/utils/convert-image'
import { it, expect, describe } from 'vitest'
import { createPhoto, createPicture } from '../images'
import { fitShape, isEdited, moveCrop, turnEdit, mirrorEdit, resizeCrop } from '../../src/runtime/editor/crop'

import type { ImageEdit } from '../../src/runtime/shared/image-edits'

const size  = { width: 800, height: 400 }
const whole = createEdit().crop

/** Four colors, one in each corner. */

async function createCorners() {
  const part = ( color: string, left: number, top: number ) => createPicture( color, 400, 200 ).png().toBuffer().then( input => ({ input, left, top }))
  return createPicture( '#fff', 800, 400 ).composite( await Promise.all([ part( '#f00', 0, 0 ), part( '#0f0', 400, 0 ), part( '#00f', 0, 200 ), part( '#fff', 400, 200 ) ])).png().toBuffer()
}

/** Names the colors at the corners of the result, from the top left. */

async function readCorners( edit: ImageEdit ) {
  const { data, width, height } = await convertImage( await createCorners(), false, edit )
  const pixels = await sharp( data ).removeAlpha().raw().toBuffer()
  const read   = ( x: number, y: number ) => [ ...pixels.subarray(( y * width + x ) * 3, ( y * width + x ) * 3 + 3 ) ].map( value => value > 128 ? 1 : 0 ).join( '' )
  const names: Record<string, string> = { '100': 'R', '010': 'G', '001': 'B', '111': 'W' }
  return `${width}x${height} ${[ read( 9, 9 ), read( width - 9, 9 ), read( 9, height - 9 ), read( width - 9, height - 9 ) ].map( color => names[color] ).join( '' )}`
}

describe( 'the frame', () => {
  it( 'takes the largest part of a shape, in the middle', () => {
    expect( fitShape( 'free', size )).toEqual( whole )
    expect( fitShape( 'original', size )).toEqual( whole )
    expect( fitShape( 'square', size )).toEqual({ x: 0.25, y: 0, width: 0.5, height: 1 })
    expect( fitShape( 'shared', { width: 1200, height: 1260 })).toEqual({ x: 0, y: 0.25, width: 1, height: 0.5 })
  })
  it( 'stays inside the picture, and keeps its shape', () => {
    const square = fitShape( 'square', size )
    expect( moveCrop( square, 2, 2 )).toEqual({ ...square, x: 0.5, y: 0 })
    expect( resizeCrop( whole, 'se', -0.4, -0.2, 'free', size )).toMatchObject({ x: 0, y: 0, width: 0.6, height: 0.8 })
    expect( resizeCrop( whole, 'nw', 5, 5, 'free', size )).toMatchObject({ x: 0.9, y: 0.9 })
    for ( const corner of [ 'nw', 'ne', 'sw', 'se' ] as const )
      for ( const [ x, y ] of [ [ -9, -9 ], [ 9, 9 ], [ -0.1, 0.05 ], [ 0.1, 0 ] ] as const ) {
        const crop = resizeCrop( square, corner, x, y, 'square', size )
        expect( crop.width * size.width ).toBeCloseTo( crop.height * size.height )
        expect( crop.width ).toBeGreaterThan( 0.05 )
        expect( Math.min( crop.x, crop.y )).toBeGreaterThan( -1e-9 )
        expect( Math.max( crop.x + crop.width, crop.y + crop.height )).toBeLessThan( 1 + 1e-9 )
      }
  })
})

describe( 'a changed picture', () => {
  it( 'is what the editor shows', async () => {
    const turn  = ( edit: ImageEdit ) => turnEdit( edit, 'free', size )
    const start = createEdit()
    expect( isEdited( start )).toBe( false )
    expect( await readCorners( start )).toBe( '800x400 RGBW' )
    expect( await readCorners( turn( start ))).toBe( '400x800 BRWG' )
    expect( await readCorners( mirrorEdit( start ))).toBe( '800x400 GRWB' )
    expect( await readCorners( mirrorEdit( turn( start )))).toBe( '400x800 RBGW' )
    expect( await readCorners( turn( mirrorEdit( start )))).toBe( '400x800 WGBR' )
    expect( await readCorners( turn( turn( mirrorEdit( start ))))).toBe( '800x400 BWRG' )
    expect( turn( turn( turn( turn( start ))))).toEqual( start )
  })
  it( 'keeps the part inside the frame, wherever that went', async () => {
    const red = { ...createEdit(), crop: { x: 0, y: 0, width: 0.4, height: 0.4 } }
    let edit  = red
    for ( let turns = 0; turns < 4; turns++ ) {
      expect( await readCorners( edit )).toBe( `${turns % 2 ? '160x320' : '320x160'} RRRR` )
      expect( await readCorners( mirrorEdit( edit ))).toContain( 'RRRR' )
      expect( await readCorners( turnEdit( mirrorEdit( edit ), 'free', size ))).toContain( 'RRRR' )
      edit = turnEdit( edit, 'free', size )
    }
  })
  it( 'gets lighter or darker, but not less transparent', async () => {
    const input = await sharp({ create: { width: 40, height: 40, channels: 4, background: { r: 100, g: 50, b: 200, alpha: 0.5 } } }).png().toBuffer()
    const { data } = await convertImage( input, false, { ...createEdit(), light: 120 })
    const [ r, g, b, alpha ] = await sharp( data ).raw().toBuffer()
    expect([ r! / 120, g! / 60, b! / 240 ].every( share => Math.abs( share - 1 ) < 0.08 )).toBe( true )
    expect( alpha ).toBeGreaterThan( 124 )
    expect( alpha ).toBeLessThan( 131 )
  })
  it( 'starts from the photo turned upright, and still loses what the phone wrote into it', async () => {
    const image = await convertImage( await createPhoto(), false, { ...createEdit(), crop: { x: 0, y: 0, width: 1, height: 0.5 } })
    expect( image ).toMatchObject({ width: 1500, height: 1500 })
    expect(( await sharp( image.data ).metadata()).exif ).toBeUndefined()
  })
  it( 'has the size of a shared link when it is for one, but not from a tiny part', async () => {
    const photo = await createPhoto()
    expect( await convertImage( photo, true, { ...createEdit(), crop: { x: 0, y: 0, width: 0.8, height: 0.21 } })).toMatchObject({ width: 1200, height: 630 })
    await expect( convertImage( photo, true, { ...createEdit(), crop: { x: 0, y: 0, width: 0.2, height: 0.05 } })).rejects.toMatchObject({ statusCode: 422 })
  })
})

it( 'reads an edit from an address, and nothing that isn\'t one', () => {
  const edit  = { crop: { x: 0.125, y: 0.25, width: 0.5, height: 0.75 }, light: 110, turns: 3, isMirrored: true }
  const query = Object.fromEntries( Object.entries( getEditQuery( edit )).map(([ key, value ]) => [ key, String( value ) ]))
  expect( readEditQuery( query )).toEqual( edit )
  expect( getEditQuery( createEdit())).not.toHaveProperty( 'mirrored', 1 )
  for ( const wrong of [ { crop: '0,0,1' }, { crop: '0,0,2,1' }, { crop: '-1,0,1,1' }, { crop: '0,0,0,1' }, { crop: 'a,b,c,d' }, { crop: '0,0,NaN,1' }, { crop: '0,0,Infinity,1' }, { turns: '4' }, { turns: '1.5' }, { light: '500' }, { light: 'x' } ])
    expect( readEditQuery({ ...query, ...wrong }), JSON.stringify( wrong )).toBeUndefined()
})
