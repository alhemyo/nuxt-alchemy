import { getStore } from '../utils/store'
import { findDraft } from '../utils/drafts'
import { undoField } from '../utils/undo-field'
import { requireEditor } from '../utils/session'
import { assertDraftRefs } from '../utils/changes'
import { readBody, defineEventHandler } from 'h3'

import type { DraftRef } from '../utils/draft-scope'

/** Undoes what an assistant did, as far as the editor saw it. What a person wrote is never undone this way. */

export default defineEventHandler( async event => {

  requireEditor( event )

  const body: unknown = await readBody( event )

  assertDraftRefs( body )

  getStore().runTogether(() => {

    for ( const item of body.drafts as ( DraftRef & { updatedAt?: unknown })[] ) {

      const draft = findDraft( item )

      if ( draft?.assistant && draft.updatedAt === item.updatedAt )
        undoField( item )

    }

  })

  return { isDeleted: true }

})
