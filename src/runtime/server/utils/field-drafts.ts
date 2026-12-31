import { isValue, getField } from '../../shared/fields'
import { validateChange } from './changes'
import { startItem } from './translations'
import { updateDraftWithUndo } from './undo'
import { findList, getFieldDefinitions } from './definitions'
import { hasOriginalItem, getPublishedDocument } from './document'
import { replaceValue, replaceItemValue } from './drafts'

import type { Editor } from './session'
import type { H3Event } from 'h3'
import type { FieldChange } from '../../types'

/**
 * Saves or removes one value as a draft.
 *
 * @returns the value as it was stored, and the key to undo the change
 */

export async function saveFieldDraft( event: H3Event, change: FieldChange, editor: Editor ) {

  const { value, schema, collection } = validateChange( change )

  const document = await getPublishedDocument( event, change )
  const list     = findList( getFieldDefinitions( collection.schema ), change.field )

  // A list is one draft, however many of its items change

  if ( list ) {

    const path      = change.field.slice( list.field.length + 1 )
    const published = getField( document, list.field ) ?? []

    const canStart = await hasOriginalItem( event, change, `${list.field}.${path.split( '.' )[0]}` )

    const { revert } = updateDraftWithUndo({ ...change, field: list.field }, published, editor, items => {
      const current = items as unknown[]
      return replaceItemValue( canStart ? startItem( current, path ) : current, path, change, value, schema )
    })

    return { value, revert }

  }

  // Nuxt Content returns null for a field that isn't in the content file

  const published  = getField( document, change.field )
  const { revert } = updateDraftWithUndo( change, isValue( published ) ? published : null, editor, current => replaceValue( current, change, value, schema ))

  return { value, revert }

}
