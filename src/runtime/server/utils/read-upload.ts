import { getHeader, createError, readRawBody } from 'h3'

import type { H3Event } from 'h3'

const MAX_MEGABYTES = 20

/**
 * Reads an uploaded file, after making sure that it fits into memory.
 *
 * @param word What to call it in messages
 */

export async function readUpload( event: H3Event, word: 'file' | 'image' ) {

  const size = Number( getHeader( event, 'content-length' ))

  // Without a size, the server would only notice a huge file after reading it

  if ( !size )
    throw createError({ statusCode: 411, message: `The ${word} is missing.` })

  if ( size > MAX_MEGABYTES * 1024 * 1024 )
    throw createError({ statusCode: 413, message: `This ${word} is too large. Use one with at most ${MAX_MEGABYTES} MB.` })

  const body = await readRawBody( event, false )

  if ( !body )
    throw createError({ statusCode: 400, message: `The ${word} is missing.` })

  return Buffer.from( body )

}
