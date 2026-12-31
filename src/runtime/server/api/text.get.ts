import { getEditor } from '../utils/session'
import { TEXT_FIELD } from '../utils/published'
import { assertStrings } from '../utils/changes'
import { findBuiltDocument } from '../utils/document'
import { getEditableCollection } from '../utils/collections'
import { describeText, findCurrentText } from '../utils/texts'
import { getQuery, createError, defineEventHandler } from 'h3'

/** Serves a text to the editor: the one of a Markdown page, or a Markdown field. */

export default defineEventHandler( async event => {

  if ( !getEditor( event ) && !import.meta.dev )
    throw createError({ statusCode: 401, message: 'You are signed out. Sign in again to continue.' })

  const reference: unknown = getQuery( event )

  assertStrings( reference, [ 'id', 'field', 'collection' ])
  getEditableCollection( reference.collection )

  const { content }     = await findBuiltDocument( event, reference )
  const { text, isOwn } = await findCurrentText( event, reference )

  return describeText( text, isOwn, reference.field === TEXT_FIELD ? ( content as { body?: unknown }).body : undefined )

})
