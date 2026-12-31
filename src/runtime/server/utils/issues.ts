import type { Draft, PublishIssue, PublishRequest } from '../../types'

export const UNSAFE_FILE = 'This can\'t be published, because of how the content file is written. Undo it, or ask a developer.'

/** A draft on its way to the site, together with the editor's decision about it. */

export interface Change extends Draft {
  request: PublishRequest
}

export function createIssue({ id, field, collection }: Change, message: string, theirs?: unknown ): PublishIssue {

  return { id, field, theirs, message, collection }

}
