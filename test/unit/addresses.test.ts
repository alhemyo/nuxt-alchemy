import { isSlug, suggestSlug } from '../../src/runtime/shared/addresses'
import { it, expect, describe } from 'vitest'

describe( 'suggestSlug', () => {
  it.each([
    [ 'Нов леб', 'nov-leb' ],
    [ 'Ѓеврек, ќебапи и џем', 'gjevrek-kjebapi-i-djem' ],
    [ 'Don\'t  miss: 20% off!', 'dont-miss-20-off' ],
    [ 'Crème brûlée & Straße', 'creme-brulee-strasse' ],
    [ '  -- ', '' ],
    [ '新しいパン', '' ]
  ])( 'turns %j into %j', ( title, slug ) => {
    expect( suggestSlug( title )).toBe( slug )
  })
  it( 'cuts a long title between words', () => {
    const slug = suggestSlug( 'bread and butter '.repeat( 12 ))
    expect( slug.length ).toBeLessThanOrEqual( 80 )
    expect( slug ).toMatch( /(bread|and|butter)$/ )
    expect( isSlug( suggestSlug( 'a'.repeat( 200 )))).toBe( true )
  })
})

describe( 'isSlug', () => {
  it( 'accepts plain addresses only', () => {
    expect([ 'fresh-bread', '2026', 'a' ].every( isSlug )).toBe( true )
    expect([ '', 'index', 'Bread', 'a--b', '-a', 'a/b', '../a', 'a.b', 'леб', 'a b' ].some( isSlug )).toBe( false )
  })
})
