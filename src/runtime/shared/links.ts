const SAFE_LINK = /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#|\.{1,2}\/)/i

/** Shown when someone enters something else. */

export const LINK_HELP = 'Use an address such as https://example.com, /about or name@example.com.'

/** Allows links to websites, mail addresses, phone numbers and places on this site. */

export function isSafeLink( address: unknown ): address is string {

  return typeof address === 'string' && SAFE_LINK.test( address ) && !/[\s\p{Cc}<>]/u.test( address )

}

/** Completes what people type as an address: `example.com` and `ana@example.com`. */

export function completeLink( address: string ) {

  const text = address.trim()

  if ( !text || isSafeLink( text ))
    return text

  if ( /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test( text ))
    return `mailto:${text}`

  return /^[^\s:/]+\.[^\s:]+$/.test( text ) ? `https://${text}` : text

}
