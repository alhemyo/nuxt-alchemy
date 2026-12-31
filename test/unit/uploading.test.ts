import { fitSize, shrinkImage } from '../../src/runtime/editor/shrink'
import { it, expect } from 'vitest'
import { explainUpload } from '../../src/runtime/editor/upload-problems'

it( 'fits a picture into a size, and never makes it larger', () => {
  expect( fitSize( 8000, 6000, 2400 )).toEqual({ width: 2400, height: 1800 })
  expect( fitSize( 3000, 9000, 2400 )).toEqual({ width: 800, height: 2400 })
  expect( fitSize( 640, 480, 2400 )).toEqual({ width: 640, height: 480 })
  expect( fitSize( 20_000, 2, 1200 )).toEqual({ width: 1200, height: 1 })
})

it( 'sends small files, moving pictures and broken ones as they are', async () => {
  const large  = 5 * 1024 * 1024
  const moving = new Uint8Array( large )
  moving.set( new TextEncoder().encode( 'RIFF....WEBPVP8X' ))
  moving[20] = 2
  for ( const file of [ new Blob([ 'x' ], { type: 'image/jpeg' }), new Blob([ moving ], { type: 'image/webp' }) ])
    expect( await shrinkImage( file )).toBe( file )
})

it( 'says when a host refuses a large upload', () => {
  expect( explainUpload({ status: 413, data: '' }, 'file' )).toBe( 'This file is too large for this site. Use a smaller one.' )
  expect( explainUpload({ status: 422, data: { message: 'This image is damaged.' } }, 'image' )).toBe( 'This image is damaged.' )
  expect( explainUpload( new Error( 'offline' ), 'image' )).toBe( 'Could not upload the image. Try again.' )
})
