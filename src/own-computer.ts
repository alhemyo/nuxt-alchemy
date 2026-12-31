import { randomBytes } from 'node:crypto'

import type { Nuxt } from '@nuxt/schema'
import type { Server, IncomingMessage } from 'node:http'

/** Tells the site's server that a request was sent from this computer. */

const HEADER = 'x-alchemy-computer'

/**
 * Marks requests from this computer with a secret, as only Nuxt's outer development server knows who asks.
 * It passes on what a sender claims about its address, so the site's own server can't tell.
 *
 * @returns the secret to compare with. Without the mark, a request counts as someone else's.
 */

export function markOwnComputer( nuxt: Nuxt ) {

  const secret = randomBytes( 32 ).toString( 'hex' )

  nuxt.hook( 'listen', server => {

    const listener = server as Server

    listener.prependListener( 'request', mark )

    // Nuxt keeps the server when it restarts, and then gets a new secret

    nuxt.hook( 'close', () => {
      listener.off( 'request', mark )
    })

  })

  return secret

  function mark({ socket, headers }: IncomingMessage ) {

    delete headers[HEADER]

    // A tunnel runs on this computer too, but says who it speaks for

    const forwarded = String( headers['x-forwarded-for'] ?? '' ).split( ',' ).map( address => address.trim()).filter( Boolean )

    if ([ socket.remoteAddress ?? '', ...forwarded ].every( isLoopback ))
      headers[HEADER] = secret

  }

}

export function isLoopback( address: string ) {

  return /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/i.test( address )

}
