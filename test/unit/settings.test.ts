import { it, expect } from 'vitest'
import { getSafePath } from '../../src/runtime/server/utils/settings'

const ORIGIN = 'https://example.com'

it( 'keeps the place someone came from', () => {
  expect( getSafePath( '/mk/story?page=2#team', ORIGIN )).toBe( '/mk/story?page=2#team' )
})

it.each([
  '//evil.example',
  '/\\evil.example',
  '/x/..//evil.example',
  '/.//evil.example',
  '/%2e//evil.example',
  '/\t/evil.example',
  'https://evil.example',
  'javascript:alert(1)',
  undefined
])( 'never leads to another website: %j', path => {
  const safe = getSafePath( path, ORIGIN )
  expect( safe ).toMatch( /^\/(?![/\\])/ )
  expect( new URL( safe, ORIGIN ).origin ).toBe( ORIGIN )
})
