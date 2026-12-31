import { getHeader } from 'h3'
import { readLimitedBody } from './limited-body'

import type { H3Event } from 'h3'

const MAX_SIZE = 10_000

/**
 * Reads what an assistant sends in the form that its standard asks for.
 *
 * @returns a function that finds a value, or undefined when it is something else
 */

export async function readAssistantForm( event: H3Event ) {

  if ( !getHeader( event, 'content-type' )?.startsWith( 'application/x-www-form-urlencoded' ) )
    return undefined

  const text = await readLimitedBody( event, MAX_SIZE )

  if ( text === undefined )
    return undefined

  const values = new URLSearchParams( text )

  return ( name: string ) => values.get( name ) ?? ''

}
