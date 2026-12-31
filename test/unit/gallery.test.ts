import { findInText } from '../../src/runtime/server/utils/image-uses'
import { it, vi, expect, describe } from 'vitest'
import { nameImage, describeUses, searchImages } from '../../src/runtime/editor/gallery'

import type { ImageUse } from '../../src/runtime/types'

vi.mock( '../../src/runtime/server/utils/site-content', () => ({}))

const upload = '/images/0123456789abcdef-1600x900.webp'
const show   = ( path: string, ...uses: ImageUse[] ) => ({ path, uses, isDraft: false })
const pages  = ( ...names: string[] ) => names.map( name => ({ name }))

describe( 'a picture in the gallery', () => {
  it( 'is named by its description', () => {
    expect( nameImage( show( upload, { name: 'home' }, { name: 'news', description: 'A loaf' }))).toBe( 'A loaf' )
    expect( nameImage( show( upload ))).toBe( 'Uploaded image, 1600 × 900' )
    expect( nameImage( show( '/brand/logo.svg' ))).toBe( 'logo.svg' )
  })
  it( 'says where it is, each page once', () => {
    expect( describeUses( show( upload ))).toBe( 'Not used in the content' )
    expect( describeUses( show( upload, ...pages( 'home', 'home' ), { name: 'news', title: 'New oven' }, { name: 'site', isShared: true }))).toBe( 'On Home, New oven, and Whole site' )
    expect( describeUses( show( upload, ...pages( 'a', 'b', 'c', 'd' )))).toBe( 'On A, B, and 2 more' )
  })
  it( 'is found by description, page and file, in any order', () => {
    const images = [ show( upload, { name: 'news', title: 'Нова печка', description: 'A dark loaf' }), show( '/brand/logo.svg', { name: 'home' }) ]
    const find   = ( words: string ) => searchImages( images, words ).map( image => image.path )
    expect( find( 'LOAF dark' )).toEqual([ upload ])
    expect( find( 'печка' )).toEqual([ upload ])
    expect( find( 'logo home' )).toEqual([ '/brand/logo.svg' ])
    expect( find( 'logo loaf' )).toEqual([])
    expect( find( ' ' )).toHaveLength( 2 )
  })
})

it( 'finds pictures in a text, with their description, and in components', () => {
  expect( findInText( `![A \\[dark\\] loaf](${upload} "x") ![](/a.png)\n\n::hero{image="/b.jpg"}\n::\n\n[Read](/news) [Menu](/files/0123456789abcdef/menu.pdf)` )).toEqual([
    { path: upload, description: 'A [dark] loaf' },
    { path: '/a.png', description: '' },
    { path: '/b.jpg' },
    { path: '/files/0123456789abcdef/menu.pdf' }
  ])
})
