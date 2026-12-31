import { openFile } from '../../src/runtime/server/utils/pages'
import { it, expect, describe } from 'vitest'

describe( 'content files', () => {
  it.each([
    [ 'fields and text', '---\n# note\ntitle: A\n---\n\nText\n' ],
    [ 'only text', 'Text\n\n---\n\nMore' ],
    [ 'a text that starts later', '\n\nText' ],
    [ 'empty fields', '---\n---\nText' ],
    [ 'Windows line ends', '---\r\ntitle: A\r\n---\r\n\r\nText\r\n' ],
    [ 'nothing', '' ]
  ])( 'stay the same without a change: %s', ( _, source ) => {
    const file = openFile( 'a.md', source )!
    expect( file.write( file.fields )).toBe( source )
  })
  it( 'change one part and keep the other', () => {
    const file = openFile( 'a.md', '---\r\ntitle: A\r\n---\r\n\r\nText\r\n' )!
    expect( file.fields ).toBe( 'title: A\n' )
    expect( file.write( 'title: B\n' )).toBe( '---\r\ntitle: B\r\n---\r\n\r\nText\r\n' )
    expect( file.write( file.fields, '\nNew\n' )).toBe( '---\r\ntitle: A\r\n---\r\n\r\nNew\r\n' )
    expect( openFile( 'a.md', '---\n---\nText' )!.write( 'title: A\n' )).toBe( '---\ntitle: A\n---\nText' )
  })
  it( 'get their first fields', () => {
    expect( openFile( 'a.md', '\nText' )!.write( 'title: A' )).toBe( '---\ntitle: A\n---\n\nText' )
    expect( openFile( 'a.md', '' )!.write( '', '\nText' )).toBe( 'Text' )
  })
  it( 'of another type can\'t be changed', () => {
    expect( openFile( 'a.csv', 'a,b' )).toBeUndefined()
    expect( openFile( 'a.yml', 'a: 1' )).toMatchObject({ fields: 'a: 1' })
  })
})
