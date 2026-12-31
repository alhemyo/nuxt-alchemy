import { ref } from 'vue'
import { getDraftKey } from './picks'
import { picked, choices } from './drafts'

import type { TodoPage } from '../types'

/** What an editor may want to fix before publishing. It never stops them. */

export const problems       = ref<TodoPage[]>([])

/** Whether nobody knows if there are any. */

export const hasCheckFailed = ref( false )

/** Looks for problems in the drafts that are about to be published. */

export async function checkPicked() {

  // Where someone else's version stays, nothing of the draft goes on the site

  const drafts = picked.value
    .filter( draft => choices.value[getDraftKey( draft )] !== 'theirs' )
    .map(({ id, field, collection }) => ({ id, field, collection }))

  try {

    problems.value       = await $fetch<TodoPage[]>( '/api/_alchemy/check', { method: 'POST', body: { drafts } })
    hasCheckFailed.value = false

  }
  catch {

    problems.value       = []
    hasCheckFailed.value = true

  }

}
