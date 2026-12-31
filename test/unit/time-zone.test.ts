import { getInput, readInput } from '../../src/runtime/editor/inputs'
import { describeValue } from '../../src/runtime/editor/values'
import { describeMoment } from '../../src/runtime/editor/history'
import { settings, definitions } from '../../src/runtime/editor/state'
import { hasMoments, addTimeZone, findTimeZonePlace } from '../../src/runtime/config/time-zone'
import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import {
  timeZone,
  ownTimeZone,
  useTimeZone,
  loadTimeZone,
  listTimeZones,
  searchTimeZones,
  describeTimeZone,
  getFirstTimeZone
} from '../../src/runtime/editor/time-zone'

import type { FieldDefinition } from '../../src/runtime/types'

vi.mock( '#imports', () => ({ useNuxtApp: () => ({}), refreshNuxtData: async () => {} }))

const define = ( field: string, kind: string, more = {}) => ({ field, kind, ...more }) as FieldDefinition
const answer = ( value: object ) => vi.stubGlobal( '$fetch', async () => ({ $alchemy: { id: 'site/site.yml', collection: 'site' }, ...value }))

beforeEach(() => {
  settings.value    = [ 'office', 'site' ]
  definitions.value = {
    site:   [ define( 'opens', 'datetime' ), define( 'timeZone', 'timezone' ) ],
    office: [ define( 'market', 'datetime', { isAsWritten: true }) ],
    news:   [ define( 'shows', 'list', { fields: [ define( 'at', 'datetime' ) ] }) ]
  }
})

afterEach(() => vi.unstubAllGlobals())

describe( 'the place of the time zone', () => {
  const collection = ( type = 'data' ) => ({ type })
  it( 'is in the first settings that are the same in every language', () => {
    const translate = ( name: string ) => [ `${name}_mk` ]
    expect( findTimeZonePlace([ 'gone', 'news', 'office', 'site', 'more' ], { news: collection( 'page' ), office: collection(), office_mk: collection(), site: collection(), more: collection() }, translate )).toBe( 'site' )
    expect( findTimeZonePlace([ 'office' ], { office: collection(), office_mk: collection() }, translate )).toBeUndefined()
  })
  it( 'is only needed for exact times', () => {
    const schema = ( at: object ) => ({ definitions: { a: { properties: { list: { items: { properties: { at } } } } } } })
    expect( hasMoments( schema({ format: 'date-time' }))).toBe( true )
    expect( hasMoments( schema({ format: 'date-time', isLocal: true }))).toBe( false )
    expect( hasMoments( schema({ format: 'date' }))).toBe( false )
  })
  it( 'keeps what the project says about it', () => {
    expect( Object.keys( addTimeZone({ name: {} }))).toEqual([ 'name', 'timeZone' ])
    expect( addTimeZone({ timeZone: { title: 'Zone' } }).timeZone ).toMatchObject({ title: 'Zone', editor: 'timezone' })
  })
})

describe( 'the time zone of the site', () => {
  it( 'is the one of this computer until a first exact time, which keeps it', async () => {
    answer({})
    await loadTimeZone()
    expect( timeZone.value ).toBe( ownTimeZone )
    const first = { id: 'site/site.yml', field: 'timeZone', value: ownTimeZone, previous: null, collection: 'site' }
    expect( getFirstTimeZone( 'site', '2027-03-01T17:30:00Z' )).toEqual( first )
    expect( getFirstTimeZone( 'news', { shows: [{ at: '2027-03-01T17:30:00Z' }] })).toEqual( first )
    expect( getFirstTimeZone( 'office', '2027-03-01T17:30' )).toBeUndefined()
    expect( getFirstTimeZone( 'site', null )).toBeUndefined()
    useTimeZone( ownTimeZone )
    expect( getFirstTimeZone( 'site', '2027-03-01T17:30:00Z' )).toBeUndefined()
  })
  it( 'counts for everyone once it is there', async () => {
    answer({ timeZone: 'Asia/Tokyo' })
    await loadTimeZone()
    const [ opens ] = definitions.value.site!
    expect( getInput( opens!, '2027-03-01T17:30:00Z' )).toBe( '2027-03-02T02:30' )
    expect( readInput( opens!, '2027-03-02T02:30' )).toBe( '2027-03-01T17:30:00Z' )
    answer({ timeZone: 'Mars/Olympus' })
    await loadTimeZone()
    expect( timeZone.value ).toBe( ownTimeZone )
  })
  it( 'doesn\'t touch a time that stays as it is written', async () => {
    answer({ timeZone: 'Asia/Tokyo' })
    await loadTimeZone()
    const [ market ] = definitions.value.office!
    expect( getInput( market!, '2027-03-01T17:30:00' )).toBe( '2027-03-01T17:30' )
    expect( getInput( market!, undefined )).toBe( '' )
    expect( readInput( market!, '2027-03-01T17:30' )).toBe( '2027-03-01T17:30' )
    expect( describeValue( market, '2027-03-01T17:30' )).toMatch( /17[:.]30|5:30/ )
  })
})

describe( 'the names of time zones', () => {
  it( 'are cities, under the name they have today', () => {
    expect( describeTimeZone( 'America/New_York' )).toEqual({ id: 'America/New_York', name: 'New York', region: 'America' })
    expect( describeTimeZone( 'America/Indiana/Knox' )).toMatchObject({ name: 'Knox', region: 'Indiana, America' })
    expect( describeTimeZone( 'Europe/Kiev' ).name ).toBe( 'Kyiv' )
    expect( describeTimeZone( 'UTC' )).toMatchObject({ name: 'UTC', region: '' })
  })
  it( 'are found by a part, the start of a city first', () => {
    const find = ( words: string ) => searchTimeZones( listTimeZones(), words ).map( option => option.name )
    expect( find( 'skop' )).toEqual([ 'Skopje' ])
    expect( find( ' new y' )).toEqual([ 'New York' ])
    expect( find( 'kiev' )).toEqual([ 'Kyiv' ])
    expect( find( 'pari' )[0] ).toBe( 'Paris' )
    expect( find( 'nowhere' )).toEqual([])
    expect( find( '' ).length ).toBeGreaterThan( 300 )
  })
})

it( 'says when something was published by the clock of the reader', () => {
  const now = new Date( 2027, 2, 5, 12 ).getTime()
  expect( describeMoment( new Date( 2027, 2, 5, 9, 5 ).getTime(), now )).toBe( 'Today, 09:05' )
  expect( describeMoment( new Date( 2027, 2, 4, 23, 50 ).getTime(), now )).toBe( 'Yesterday, 23:50' )
})
