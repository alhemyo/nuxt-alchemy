import { rememberFile } from '../utils/undo'
import { saveFieldDraft } from '../utils/field-drafts'
import { assertOwnComputer } from '../utils/settings'
import { getEditor, requireEditor } from '../utils/session'
import { assertChange, validateChange } from '../utils/changes'
import { readBody, createError, defineEventHandler } from 'h3'

import type { FieldChange } from '../../types'

/** Saves or removes one value: as a draft for editors, or in the file for a developer who isn't signed in. */

export default defineEventHandler( async event => {

  // The file code is left out of production builds, import included

  if ( import.meta.dev && !getEditor( event )) {

    assertOwnComputer( event )

    const change: unknown = await readBody( event )

    assertChange( change )
    assertPlain( change )

    const { saveToFile } = await import( '../utils/content-files' )

    const { file, value } = await saveToFile( change )

    return { value, revert: rememberFile( file ), target: 'file' }

  }

  const editor          = requireEditor( event )
  const change: unknown = await readBody( event )

  assertChange( change )
  assertPlain( change )

  return { ...await saveFieldDraft( event, change, editor ), target: 'draft' }

})

/** Markdown from a browser could hold anything, such as HTML. The server writes it itself, from checked parts. */

function assertPlain( change: FieldChange ) {

  if ( change.value !== null && validateChange( change ).kind === 'markdown' )
    throw createError({ statusCode: 400, message: 'This field can\'t be edited here.' })

}
