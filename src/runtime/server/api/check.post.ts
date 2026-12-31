import { checkDrafts } from '../utils/publishing-check'
import { requireEditor } from '../utils/session'
import { assertDraftRefs } from '../utils/changes'
import { readBody, defineEventHandler } from 'h3'

/** Lists what is left to do in some drafts, before they are published. */

export default defineEventHandler( async event => {

  requireEditor( event )

  const body: unknown = await readBody( event )

  assertDraftRefs( body )

  return checkDrafts( event, body.drafts )

})
