import { findTodo } from './todo'
import { runWithDrafts } from './draft-scope'
import { findNewTasks, findUntranslated } from './new-tasks'

import type { H3Event } from 'h3'
import type { DraftRef } from './draft-scope'

/**
 * Finds what an editor may want to fix before some drafts are published. It looks at the site as it will be with
 * only those, as a page they link to may be a draft that stays one.
 */

export async function checkDrafts( event: H3Event, drafts: DraftRef[] ) {

  const before = await runWithDrafts( [], () => findTodo( event ))
  const after  = await runWithDrafts( drafts, () => findTodo( event, findUntranslated( before )))

  return findNewTasks( before, after, drafts )

}
