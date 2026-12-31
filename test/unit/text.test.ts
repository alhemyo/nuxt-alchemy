import { cleanText, cleanLongText } from '../../src/runtime/server/utils/text'
import { it, expect, describe } from 'vitest'

describe( 'cleanText', () => {
  it( 'trims and joins lines and non-breaking spaces', () => {
    expect( cleanText( '  Fresh\n\nbread\u00A0daily ' )).toBe( 'Fresh bread daily' )
  })
  it( 'removes control characters', () => {
    expect( cleanText( 'Fre\u0000sh\u001B' )).toBe( 'Fresh' )
  })
  it( 'keeps Cyrillic, emoji and HTML characters', () => {
    expect( cleanText( 'Свеж леб 👩‍🍳 <b>&</b>' )).toBe( 'Свеж леб 👩‍🍳 <b>&</b>' )
  })
})

it( 'keeps paragraphs in long text', () => {
  expect( cleanLongText( ' One  two \r\nthree\n\n\n\n four\u0000 ' )).toBe( 'One two\nthree\n\nfour' )
})
