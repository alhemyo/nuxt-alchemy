import { requireEditor } from '../utils/session'
import { assertStrings } from '../utils/changes'
import { restoreChanges } from '../utils/restoring'
import { getVersionChanges } from '../utils/history'
import { readBody, createError, defineEventHandler } from 'h3'

/** Undoes changes of an earlier version, as drafts. The browser only names them, and never sends a value. */

export default defineEventHandler( async event => {

  const editor        = requireEditor( event )
  const body: unknown = await readBody( event )

  assertStrings( body, [ 'version' ])

  const { version, changes, isConfirmed } = body as { version: string, changes?: unknown, isConfirmed?: unknown }

  if ( !Array.isArray( changes ) || !changes.length )
    throw createError({ statusCode: 400, message: 'The change is incomplete.' })

  for ( const change of changes )
    assertStrings( change, [ 'id', 'field', 'collection' ])

  const known  = await getVersionChanges( event, version )
  const chosen = known.filter( item => changes.some( change => change.id === item.id && change.field === item.field && change.collection === item.collection ))

  return { restored: await restoreChanges( event, chosen, editor, isConfirmed === true ) }

})
