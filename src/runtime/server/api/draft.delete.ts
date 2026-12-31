import { undoPage } from '../utils/page-changes'
import { PAGE_FIELD } from '../utils/page-state'
import { keepImage } from '../utils/image-state'
import { getStoredName } from '../../shared/files'
import { findDraft, deleteDraft } from '../utils/drafts'
import { findMissingUploads } from '../utils/uploads'
import { assertStrings } from '../utils/changes'
import { requireEditor } from '../utils/session'
import { readBody, defineEventHandler } from 'h3'

import type { DocumentRef } from '../../types'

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

/** What is on the site shows again, with pictures that were about to be deleted. */

function undoField( reference: DocumentRef & { field: string }) {

  const draft = findDraft( reference )

  for ( const path of draft ? findMissingUploads( draft.base, draft.value ) : [] )
    keepImage( getStoredName( path )! )

  deleteDraft( reference )

}
