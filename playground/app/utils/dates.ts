const DAY = 24 * 60 * 60 * 1000

/** Counts calendar days from today, whatever the visitor's time zone. */

export function getDaysUntil( day: string ) {

  const now   = new Date()
  const today = Date.UTC( now.getFullYear(), now.getMonth(), now.getDate())

  return Math.round(( Date.parse( `${day}T00:00:00Z` ) - today ) / DAY )

}
