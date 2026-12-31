import { renderText } from '../utils/render'
import { TEXT_FIELD } from '../utils/published'
import { writeEdit } from '../utils/text-edits'
import { saveFieldDraft } from '../utils/field-drafts'
import { assertTextEdit } from '../utils/changes'
import { assertOwnComputer } from '../utils/settings'
import { findBuiltDocument } from '../utils/document'
import { getEditor, requireEditor } from '../utils/session'
import { rememberFile, updateDraftWithUndo } from '../utils/undo'
import { readBody, defineEventHandler } from 'h3'
import { describeText, findCurrentText } from '../utils/texts'

import type { SavedText } from '../../types'

/** Saves a whole text: the one of a Markdown page, or a Markdown field. Only its changed parts are written again. */

export default defineEventHandler( async event => {

  // The file code is left out of production builds, import included

  const isFile = Boolean( import.meta.dev ) && !getEditor( event )

  if ( isFile )
    assertOwnComputer( event )

  const editor        = isFile ? undefined : requireEditor( event )
  const edit: unknown = await readBody( event )

  assertTextEdit( edit )

  // Refuses a page that doesn't exist, or isn't editable

  const { content } = await findBuiltDocument( event, edit )

  const { id, field, collection } = edit
  const { text, isOwn, stored, published } = await findCurrentText( event, edit )

  const reference = { id, field, collection }
  const next      = writeEdit( text, edit )
  const isSame    = next === text

  let revert: string | undefined

  if ( !isSame && import.meta.dev && !editor ) {

    const { saveToFile, saveTextToFile } = await import( '../utils/content-files' )

    if ( field === TEXT_FIELD )
      revert = rememberFile( await saveTextToFile( edit ))
    else
      revert = rememberFile(( await saveToFile({ ...reference, value: next, previous: stored })).file )

  }
  else if ( !isSame && editor && field === TEXT_FIELD ) {

    revert = updateDraftWithUndo( reference, published, editor, () => next ).revert

  }
  else if ( !isSame && editor ) {

    revert = ( await saveFieldDraft( event, { ...reference, value: next, previous: stored }, editor )).revert

  }

  // Emptying a translation brings back the original. The draft says so already, but a file is read again later.

  const current = isSame || isFile ? { isOwn: isSame ? isOwn : true, text: next } : await findCurrentText( event, reference )
  const built   = field === TEXT_FIELD ? ( content as { body?: unknown }).body : undefined

  const value: SavedText = {
    text:     await describeText( current.text, current.isOwn, built ),
    value:    current.text || null,
    rendered: ( await renderText( current.text, { built })).body
  }

  return { value, revert, target: isFile ? 'file' : 'draft' }

})
