import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { it, expect, afterEach, beforeEach } from 'vitest'
import { rmSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { writeTimeZone, findSettingsFile, hasTimeZoneValue } from '../../src/time-zone-file'

import type { EditableCollection } from '../../src/runtime/types'

const FILE = 'content/site.yml'

let root = ''

const read  = () => readFileSync( join( root, FILE ), 'utf8' )
const write = ( text: string ) => { mkdirSync( join( root, 'content' ), { recursive: true }); writeFileSync( join( root, FILE ), text ) }

beforeEach(() => { root = mkdtempSync( join( tmpdir(), 'alchemy-zone-' )) })
afterEach(() => rmSync( root, { recursive: true, force: true }))

it( 'creates the settings with the time zone', () => {
  expect( hasTimeZoneValue( root, FILE )).toBe( false )
  expect( writeTimeZone( root, FILE, 'Europe/Skopje' )).toBe( true )
  expect( read()).toMatch( /^# Values for the whole site.*\ntimeZone: Europe\/Skopje\n$/ )
  expect( hasTimeZoneValue( root, FILE )).toBe( true )
})

it( 'adds it to settings that are there, and leaves the rest alone', () => {
  write( '# Shop\nprice: 45 # euros\nopen: true\n' )
  expect( writeTimeZone( root, FILE, 'Europe/Skopje' )).toBe( true )
  expect( read()).toBe( '# Shop\nprice: 45 # euros\nopen: true\ntimeZone: Europe/Skopje\n' )
})

it( 'knows when someone decided already, and an empty file', () => {
  for ( const [ text, isThere ] of [[ 'timeZone: Asia/Tokyo\n', true ], [ 'timeZone: null\n', true ], [ '', false ], [ '# Nothing yet\n', false ]] as const ) {
    write( text )
    expect( hasTimeZoneValue( root, FILE )).toBe( isThere )
  }
})

it( 'only fills in a single YAML file', () => {
  const find = ( include: string ) => findSettingsFile({ sources: [{ folder: 'content', include }] } as unknown as EditableCollection )
  expect([ find( 'site.yml' ), find( 'site.json' ), find( 'site/*.yml' ), find( '{a,b}.yml' ) ]).toEqual([ FILE, undefined, undefined, undefined ])
})
