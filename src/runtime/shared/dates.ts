const MINUTE = 60 * 1000
const DAY    = 24 * 60 * MINUTE

/** Tells whether a text is a real calendar day, such as `2027-03-01`. */

export function isCalendarDate( value: string ) {

  if ( !/^\d{4}-\d{2}-\d{2}$/.test( value ))
    return false

  const date = new Date( `${value}T00:00:00Z` )

  // JavaScript turns 31 February into 3 March instead of refusing it

  return !Number.isNaN( date.getTime()) && date.toISOString().startsWith( value )

}

/** Tells whether a text is an exact moment, such as `2027-03-01T17:30:00Z`. A time without a zone is not. */

export function isMoment( value: string ) {

  const hasForm = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test( value )

  return hasForm && isCalendarDate( value.slice( 0, 10 )) && !Number.isNaN( Date.parse( value ))

}

/** Tells whether a text is a day and a time as someone would write them, such as `2027-03-01T18:30`. */

export function isLocalTime( value: string ) {

  return /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?$/.test( value ) && isCalendarDate( value.slice( 0, 10 ))

}

/** Tells whether a text names a time zone, such as `Europe/Paris`. */

export function isTimeZone( name: string ) {

  try {

    return Boolean( new Intl.DateTimeFormat( 'en', { timeZone: name }))

  }
  catch {

    return false

  }

}

/**
 * Turns a moment into the time on the clock in a time zone, in the form a date and time input uses.
 *
 * @returns a text such as `2027-03-01T18:30`, or undefined when the value is not a moment
 */

export function getClockTime( moment: string, timeZone: string ) {

  if ( !isMoment( moment ))
    return undefined

  // Sweden writes dates the way inputs do: 2027-03-01 18:30

  const format = new Intl.DateTimeFormat( 'sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'short' })

  return format.format( new Date( moment )).replace( ' ', 'T' )

}

/**
 * Finds the moment at which clocks in a time zone show a time.
 *
 * When clocks go back, a time happens twice and the first one is used.
 *
 * @returns undefined when the time is skipped because clocks go forward
 */

export function getMoment( clockTime: string, timeZone: string ) {

  const asUtc = Date.parse( `${clockTime}Z` )

  if ( Number.isNaN( asUtc ))
    return undefined

  // The zone's difference to UTC can change that day, so try the ones from a day before and after

  const moments = [ asUtc - DAY, asUtc + DAY ]
    .map( time => asUtc - getDifference( time, timeZone ))
    .sort(( a, b ) => a - b )
    .map( time => new Date( time ).toISOString().replace( '.000Z', 'Z' ))

  return moments.find( moment => getClockTime( moment, timeZone ) === clockTime )

}

/** Tells how far the clocks in a time zone are ahead of UTC, in milliseconds. */

function getDifference( time: number, timeZone: string ) {

  const minute = Math.floor( time / MINUTE ) * MINUTE
  const clock  = getClockTime( new Date( minute ).toISOString(), timeZone )

  return Date.parse( `${clock}Z` ) - minute

}
