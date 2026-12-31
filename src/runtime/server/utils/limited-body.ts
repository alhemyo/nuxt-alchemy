import { getHeader, readRawBody } from 'h3'

import type { H3Event } from 'h3'

/**
 * Reads a text that anyone may have sent, and stops when it is too long.
 *
 * @param maxSize In bytes
 * @returns undefined when it is too long
 */

export async function readLimitedBody( event: H3Event, maxSize: number ) {

  const request = event.node.req
  const length  = getHeader( event, 'content-length' )

  if ( Number( length ?? 0 ) > maxSize )
    return undefined

  // Without a length, only counting tells how long it is. A host that read it already has a limit of its own.

  let size = 0

  if ( length === undefined && getHeader( event, 'transfer-encoding' )) {

    request.on( 'data', ( chunk: Buffer ) => {

      size += chunk.length

      if ( size > maxSize )
        request.destroy( new Error( 'Too long' ))

    })

  }

  const text = await readRawBody( event ).catch(() => undefined )

  return size > maxSize || Buffer.byteLength( text ?? '' ) > maxSize ? undefined : text ?? ''

}
