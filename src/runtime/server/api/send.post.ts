import { getStore } from '../utils/store'
import { isMarkdown, mergeDraft } from '../utils/draft-texts'
import { requireEditor } from '../utils/session'
import { assertChoices } from '../utils/changes'
import { readBody, defineEventHandler } from 'h3'

import type { PublishIssue } from '../../types'
import type { DraftConflict } from '../utils/bundles'

/** Sends the changes that waited in the editor's browser. The answer has those that need a decision first. */

export default defineEventHandler( async event => {

  requireEditor( event )

  const { choices } = await readBody<{ choices?: unknown } | undefined>( event ) ?? {}

  if ( choices !== undefined )
    assertChoices( choices )

  const conflicts = await getStore().save({ choices })

  return { issues: conflicts.map( describeConflict ) }

})

function describeConflict({ mine, theirs }: DraftConflict ): PublishIssue {

  const { id, field, collection } = mine

  const canCompare = isMarkdown( mine ) && [ mine.value, theirs.value ].every( item => typeof item === 'string' )

  return {
    id,
    field,
    collection,
    theirs:  theirs.value,
    message: 'Someone else changed this too. Choose which version to keep.',
    ...canCompare && { parts: mergeDraft( mine, theirs.value as string ).parts }
  }

}
