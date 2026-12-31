import { it, expect } from 'vitest'
import { readOrigin, readEmails, isEmail } from '../../src/cli/settings'

it( 'reads an address as someone would type it', () => {
  expect([ 'example.com', ' https://example.com/news?a=1'.trim(), 'http://localhost:3000/' ].map( readOrigin )).toEqual([ 'https://example.com', 'https://example.com', 'http://localhost:3000' ])
  expect([ 'http://example.com', 'example', 'a b', '' ].map( readOrigin )).toEqual([ undefined, undefined, undefined, undefined ])
})

it( 'reads who may edit', () => {
  expect( readEmails( ' ana@example.com, ,bo@example.com,' )).toEqual([ 'ana@example.com', 'bo@example.com' ])
  expect([ 'ana@example.com', 'ana', 'ana@example', 'a b@example.com' ].map( isEmail )).toEqual([ true, false, false, false ])
})
