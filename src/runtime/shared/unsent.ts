/**
 * Carries changes that aren't sent to GitHub yet, both ways. The browser keeps them for the server, and can't read them.
 * They start with how many there are: `3.sealed`.
 */

export const UNSENT_HEADER = 'x-alchemy-unsent'

/** Says that the server can't read them any more, such as after the site got another key. */

export const UNSENT_LOST_HEADER = 'x-alchemy-unsent-lost'

/** What a browser sends that has none, but can keep some. */

export const NOTHING_UNSENT = '0.'

/** Proxies in front of a site refuse longer headers. Past this, changes are sent to GitHub right away. */

export const MAX_UNSENT_LENGTH = 6000

export function countUnsent( unsent: string ) {

  return Number.parseInt( unsent ) || 0

}
