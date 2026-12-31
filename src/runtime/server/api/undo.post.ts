import { assertStrings } from '../utils/changes'
import { assertOwnComputer } from '../utils/settings'
import { getEditor, requireEditor } from '../utils/session'
import { readBody, defineEventHandler } from 'h3'
import { recallFile, rememberFile, undoDraftChange } from '../utils/undo'

/** Takes back a change that was just saved. The answer has a key to make it again. */

export default defineEventHandler( async event => {

  // The file code is left out of production builds, import included

  if ( import.meta.dev && !getEditor( event )) {

    assertOwnComputer( event )

    const body: unknown = await readBody( event )

    assertStrings( body, [ 'key' ])

    const { restoreFile } = await import( '../utils/content-files' )

    const change = recallFile( body.key )

    await restoreFile( change )

    return { revert: rememberFile( change ), target: 'file' }

  }

  const editor        = requireEditor( event )
  const body: unknown = await readBody( event )

  assertStrings( body, [ 'key' ])

  return { revert: await undoDraftChange( event, body.key, editor ), target: 'draft' }

})
