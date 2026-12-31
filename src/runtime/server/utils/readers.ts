import { getEditor } from './session'
import { hasPreview } from './previews'
import { setResponseHeader } from 'h3'

import type { H3Event } from 'h3'

/** What someone gets to see of the content. */

export interface Reader {
  /** Whether what they get can be edited on the page. */
  canEdit:    boolean
  /** Whether they came with a preview link. They see the drafts, but nothing else that is for editors. */
  isPreview:  boolean
  withDrafts: boolean
}

export const VISITOR: Reader = { canEdit: false, isPreview: false, withDrafts: false }

/** Tells whether someone sees the drafts: an editor, or anyone with a preview link. */

export function seesDrafts( event: H3Event ) {

  return Boolean( getEditor( event )) || hasPreview( event )

}

/** Finds out who asks, and keeps what only some may see out of every cache. */

export function findReader( event: H3Event ): Reader {

  const isEditor  = Boolean( getEditor( event ))
  const isPreview = !isEditor && hasPreview( event )

  // Nitro refuses to cache a response marked like this, whatever the project's cache rules say

  if ( isEditor || isPreview )
    setResponseHeader( event, 'cache-control', 'private, no-store' )

  // In development, anyone on this computer may edit the content files without signing in

  return { isPreview, canEdit: isEditor || ( Boolean( import.meta.dev ) && !isPreview ), withDrafts: isEditor || isPreview }

}
