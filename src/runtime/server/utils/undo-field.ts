import { keepImage } from './image-state'
import { getStoredName } from '../../shared/files'
import { findDraft, undoDraft } from './drafts'
import { findMissingUploads } from './uploads'

import type { DraftRef } from './draft-scope'

/** Shows what was there before a draft, with pictures that were about to be deleted. */

export function undoField( reference: DraftRef ) {

  const draft = findDraft( reference )

  if ( !draft )
    return

  const { base, kept, value } = draft

  for ( const path of findMissingUploads( kept?.value ?? base, value ))
    keepImage( getStoredName( path )! )

  undoDraft( draft )

}
