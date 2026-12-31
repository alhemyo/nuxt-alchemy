import { isGroup, findItem, getField } from '../../shared/fields'
import { assertOwnComputer } from '../utils/settings'
import { renderItems } from '../utils/rendered'
import { rememberItem } from '../utils/removed-items'
import { assertListChange } from '../utils/changes'
import { getPublishedDocument } from '../utils/document'
import { getEditableCollection } from '../utils/collections'
import { getEditor, requireEditor } from '../utils/session'
import { rememberFile, updateDraftWithUndo } from '../utils/undo'
import { readBody, defineEventHandler } from 'h3'

import {
  applyEntries,
  referToItems,
  planListChange,
  getListDefinition
} from '../utils/lists'

import type { ListChange } from '../../types'

/** Adds, removes or moves one item of a list, and returns the whole list as it is now. */

export default defineEventHandler( async event => {

  // The file code is left out of production builds, import included

  if ( import.meta.dev && !getEditor( event )) {

    assertOwnComputer( event )

    const change: unknown = await readBody( event )

    assertListChange( change )

    const { saveListToFile } = await import( '../utils/content-files' )

    const { file, items, before } = await saveListToFile( change )

    const undo = rememberRemoved( change, before )

    await renderItems( items, getListDefinition( getEditableCollection( change.collection ), change.field ))

    return { undo, value: referToItems( items, change, change.field ), revert: rememberFile( file ), target: 'file' }

  }

  const editor          = requireEditor( event )
  const change: unknown = await readBody( event )

  assertListChange( change )

  const collection = getEditableCollection( change.collection )

  const definition = getListDefinition( collection, change.field )

  const published = getField( await getPublishedDocument( event, change ), change.field ) ?? []

  let undo: string | undefined

  const { value, revert } = updateDraftWithUndo( change, published, editor, current => {
    const list = current as unknown[]
    undo = rememberRemoved( change, list )
    return applyEntries( list, planListChange( change, collection, list ))
  })

  const items = value as unknown[]

  await renderItems( items, definition )

  return { undo, value: referToItems( items, change, change.field ), revert, target: 'draft' }

})

/** @param items The list before the change */

function rememberRemoved( change: ListChange, items: unknown[] ) {

  const index = change.action === 'remove' ? findItem( items, change.item ) : -1
  const next  = items[index + 1]

  return index === -1 ? undefined : rememberItem( change, { index, value: items[index], next: isGroup( next ) ? String( next.id ) : undefined })

}
