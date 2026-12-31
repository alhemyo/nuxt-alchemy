import { it, expect, describe } from 'vitest'
import { getMoment, getClockTime } from '../../src/runtime/shared/dates'

describe( 'times', () => {
  it.each([
    [ 'UTC', '2027-03-01T17:30', '2027-03-01T17:30:00Z' ],
    [ 'Europe/Paris', '2027-03-01T18:30', '2027-03-01T17:30:00Z' ],
    [ 'Europe/Paris', '2027-07-01T18:30', '2027-07-01T16:30:00Z' ],
    [ 'Europe/Paris', '2027-01-01T00:15', '2026-12-31T23:15:00Z' ],
    [ 'America/New_York', '2027-03-14T03:00', '2027-03-14T07:00:00Z' ],
    [ 'Asia/Kathmandu', '2027-03-01T00:00', '2027-02-28T18:15:00Z' ],
    [ 'Pacific/Kiritimati', '2027-03-01T10:00', '2027-02-28T20:00:00Z' ]
  ])( 'in %s: %s', ( timeZone, clockTime, moment ) => {
    expect( getMoment( clockTime, timeZone )).toBe( moment )
    expect( getClockTime( moment, timeZone )).toBe( clockTime )
  })
  it( 'that clocks skip are refused, and the first of two is used', () => {
    expect( getMoment( '2027-03-28T02:30', 'Europe/Paris' )).toBeUndefined()
    expect( getMoment( '2027-10-31T02:30', 'Europe/Paris' )).toBe( '2027-10-31T00:30:00Z' )
  })
  it( 'without a zone or that make no sense are not guessed', () => {
    for ( const value of [ '2027-03-01T17:30', 'undefined', '' ])
      expect( getClockTime( value, 'UTC' )).toBeUndefined()
    expect( getMoment( '', 'UTC' )).toBeUndefined()
  })
})
