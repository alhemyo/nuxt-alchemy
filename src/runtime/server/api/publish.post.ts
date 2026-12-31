import { publishDrafts } from '../utils/publishing'
import { requireEditor } from '../utils/session'
import { assertPublishRequests } from '../utils/changes'
import { readBody, defineEventHandler } from 'h3'

/** Puts drafts on the site for everyone. */

export default defineEventHandler( async event => {

  const editor        = requireEditor( event )
  const body: unknown = await readBody( event )

  assertPublishRequests( body )

  const published = await publishDrafts( event, editor, body.drafts, body.message )

  return { published }

})
