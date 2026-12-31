import { undoPage } from '../utils/page-changes'
import { PAGE_FIELD } from '../utils/page-state'
import { undoField } from '../utils/undo-field'
import { assertStrings } from '../utils/changes'
import { requireEditor } from '../utils/session'
import { readBody, defineEventHandler } from 'h3'

/** Undoes one draft, so editors see the published text again. */

export default defineEventHandler( async event => {

  requireEditor( event )

  const draft: unknown = await readBody( event )

  assertStrings( draft, [ 'id', 'field', 'collection' ])

  // A new page goes with everything written on it

  if ( draft.field === PAGE_FIELD )
    undoPage( draft )
  else
    undoField( draft )

  return { isDeleted: true }

})
