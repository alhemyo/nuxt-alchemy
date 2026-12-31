import { IMAGES } from '../utils/image-state'
import { PAGE_FIELD } from '../utils/page-state'
import { requireEditor } from '../utils/session'
import { compareChanges } from '../utils/restoring'
import { getVersionChanges } from '../utils/history'
import { describeDraft, describeImageDraft, describePageDraft } from '../utils/draft-texts'
import { getQuery, defineEventHandler } from 'h3'

import type { HistoryChange } from '../../types'

/** Lists what one version changed, before and after, and what became of it since. */

export default defineEventHandler( async event => {

  requireEditor( event )

  const changes  = await getVersionChanges( event, getQuery( event ).version )
  const compared = await compareChanges( event, changes )

  return compared.map<HistoryChange>(({ state, change }) => ({
    ...change.collection === IMAGES ? describeImageDraft( change ) : change.field === PAGE_FIELD ? describePageDraft( change, []) : describeDraft( change ),
    state
  }))

})
