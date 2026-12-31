import { ref } from 'vue'
import { openFields } from './opening'
import { MIN_WORDS } from '../shared/words'

import type { FoundPage, FoundPlace } from '../types'

/** What someone looks for. It stays, so they can go from one place to the next. */

export const search = ref( '' )

/** Where it is. Missing until there is an answer. */

export const found  = ref<FoundPage[]>()

let latestRequest = 0

/** Looks for the words on the whole site. */

export async function find() {

  const request = ++latestRequest
  const words   = search.value.trim()

  if ( words.length < MIN_WORDS ) {

    found.value = undefined
    return

  }

  const pages = await $fetch<FoundPage[]>( '/api/_alchemy/find', { query: { words } })

  // An answer for what was typed before can come later

  if ( request === latestRequest )
    found.value = pages

}

/** Goes to one place, and selects the words there. */

export function openPlace( page: FoundPage, { field, index, words, isLink, address }: FoundPlace ) {

  const { id, collection } = page

  const step = {
    field,
    index,
    cue:       address ?? words,
    kind:      isLink ? 'link' as const : 'fill' as const,
    note:      'Found here',
    reference: { id, collection }
  }

  return openFields( page, [ step ], 'find' )

}
