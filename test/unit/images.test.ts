import sharp from 'sharp'

import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { convertImage } from '../../src/runtime/server/utils/convert-image'
import { rmSync, mkdtempSync } from 'node:fs'
import { createPhoto, createPicture } from '../images'
import { it, vi, expect, afterAll, describe } from 'vitest'
import { getImageSize, isShareImage, isImageSource, getImageAddress } from '../../src/runtime/shared/images'

const folder = mkdtempSync( join( tmpdir(), 'alchemy-' ))
const editor = { name: 'Ana', email: 'ana@example.com' }

vi.mock( '#imports', () => ({ useRuntimeConfig: () => ({ alchemy: { database: join( folder, 'alchemy.sqlite' ) } }) }))

afterAll(() => rmSync( folder, { recursive: true }))

describe( 'an uploaded image', () => {
  it( 'is turned upright, made smaller and loses what the phone wrote into it', async () => {
    const photo = await createPhoto()
    expect(( await sharp( photo ).metadata()).exif?.toString( 'latin1' )).toContain( 'SecretPhone' )
    const image = await convertImage( photo )
    const { exif, xmp, iptc, icc, format, orientation } = await sharp( image.data ).metadata()
    expect({ exif, xmp, iptc, icc, format, orientation }).toEqual({ format: 'webp' })
    expect( image ).toMatchObject({ width: 1200, height: 2400 })
    expect( image.name ).toMatch( /^[0-9a-f]{16}-1200x2400\.webp$/ )
    expect( image.data.toString( 'latin1' )).not.toContain( 'SecretPhone' )
  })
  it( 'keeps its size when it is small, and gets the same name every time', async () => {
    const [ first, again, other ] = await Promise.all([ '#fff', '#fff', '#000' ].map( async color => convertImage( await createPicture( color ).png().toBuffer())))
    expect( first ).toMatchObject({ width: 60, height: 40 })
    expect( again!.name ).toBe( first!.name )
    expect( other!.name ).not.toBe( first!.name )
  })
  it( 'has to be a still JPEG, PNG or WebP, whatever its name says', async () => {
    const frames = Buffer.concat([ Buffer.alloc( 40 * 40 * 3, 0 ), Buffer.alloc( 40 * 40 * 3, 255 ) ])
    const moving = await sharp( frames, { raw: { width: 40, height: 80, channels: 3, pageHeight: 40 } }).webp({ loop: 0, delay: [ 100, 100 ] }).toBuffer()
    const jpeg   = await createPicture().jpeg().toBuffer()
    const status = ( input: Buffer ) => convertImage( input ).then(() => 200, error => error.statusCode )
    expect( await status( Buffer.from( '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>' ))).toBe( 415 )
    expect( await status( await createPicture().gif().toBuffer())).toBe( 415 )
    expect( await status( Buffer.from( 'hello' ))).toBe( 415 )
    expect( await status( moving )).toBe( 415 )
    expect( await status( jpeg.subarray( 0, 100 ))).toBe( 422 )
  })
  it( 'becomes a JPEG of one size for shared links', async () => {
    const image = await convertImage( await createPhoto(), true )
    const { exif, format, width, height } = await sharp( image.data ).metadata()
    expect({ exif, format, width, height }).toEqual({ format: 'jpeg', width: 1200, height: 630 })
    expect( image.name ).toMatch( /^[0-9a-f]{16}-1200x630\.jpg$/ )
    const clear = await sharp({ create: { width: 700, height: 700, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer()
    expect([ ...( await sharp(( await convertImage( clear, true )).data ).raw().toBuffer()).subarray( 0, 3 ) ]).toEqual([ 255, 255, 255 ])
    await expect( convertImage( await createPicture().png().toBuffer(), true )).rejects.toMatchObject({ statusCode: 422, message: expect.stringContaining( 'too small' ) })
  })
  it( 'is cleaned up when nobody used it for a month', async () => {
    const { getDatabase } = await import( '../../src/runtime/server/utils/database' )
    const { storeImage, findStoredImage } = await import( '../../src/runtime/server/utils/images' )
    const [ used, unused, published, fresh ] = await Promise.all([ '#111', '#222', '#333', '#444' ].map( async color => convertImage( await createPicture( color ).png().toBuffer())))
    for ( const image of [ used!, unused!, published! ])
      storeImage( image, editor )
    getDatabase().exec( 'UPDATE images SET created_at = 1' )
    getDatabase().prepare( 'UPDATE images SET version = ? WHERE name = ?' ).run( 'commit', published!.name )
    getDatabase().prepare( 'INSERT INTO drafts VALUES ( \'home\', \'home.yml\', \'body\', ?, \'""\', \'Ana\', \'ana@example.com\', 1, \'\' )' ).run( JSON.stringify( `![](/images/${used!.name})` ))
    storeImage( fresh!, editor )
    expect([ used, unused, published, fresh ].map( image => Boolean( findStoredImage( image!.name )))).toEqual([ true, false, true, true ])
    getDatabase().close()
  })
})

it( 'reads the size of an upload from its name', () => {
  expect( getImageSize( '/images/0123456789abcdef-1600x900.webp' )).toEqual({ width: 1600, height: 900 })
  expect( getImageSize( '/images/0123456789abcdef-1200x630.jpg' )).toEqual({ width: 1200, height: 630 })
  expect( getImageSize( '/brand/logo.png' )).toBeUndefined()
  expect([ '/images/0123456789abcdef-1200x630.jpg', '/images/0123456789abcdef-1200x630.webp', '/team.jpg' ].map( isShareImage )).toEqual([ true, false, false ])
})

it( 'allows addresses of images only', () => {
  for ( const source of [ '/a.png', 'https://example.com/a.png' ])
    expect( isImageSource( source )).toBe( true )
  for ( const source of [ 'javascript:alert(1)', 'data:image/svg+xml,x', '//evil.example/a.png', '/\\evil.example/a.png', '/a b.png', '', undefined ])
    expect( isImageSource( source )).toBe( false )
})

it( 'adds the folder a site is in, once', () => {
  expect( getImageAddress( '/a.png', '/' )).toBe( '/a.png' )
  expect( getImageAddress( '/a.png', '/shop/' )).toBe( '/shop/a.png' )
  expect( getImageAddress( '/shop/a.png', '/shop/' )).toBe( '/shop/a.png' )
  expect( getImageAddress( 'https://example.com/a.png', '/shop/' )).toBe( 'https://example.com/a.png' )
})
