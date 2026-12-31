/** Writes a day such as 2027-03-01 in words. A day has no time zone, so none may move it. */

export function formatDay( day: string, locale: string ) {

  return new Date( `${day.slice( 0, 10 )}T00:00:00Z` ).toLocaleDateString( locale, { dateStyle: 'long', timeZone: 'UTC' })

}
