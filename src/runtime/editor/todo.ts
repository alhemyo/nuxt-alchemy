import { languages } from './state'
import { ref, computed } from 'vue'
import { openFields } from './opening'

import type { Panel } from './panels'
import type { PageTask, TodoPage } from '../types'

/** Everything that is left to do on the site, in all languages. */

export const todo        = ref<TodoPage[]>([])

/** Languages of the site. Empty when its content has none. */

export const siteLocales = computed(() => [ ...new Set( Object.values( languages.value )) ])

let latestRequest = 0

export async function loadTodo() {

  const request = ++latestRequest
  const found   = await $fetch<TodoPage[]>( '/api/_alchemy/todo' )

  // An older answer that comes later may miss what was just done

  if ( request === latestRequest )
    todo.value = found

}

/**
 * Goes to where something is left to do, and opens it ready to type.
 *
 * @param panel The list it was chosen from
 */

export function openTask( page: TodoPage, { cue, kind, fields }: PageTask, panel: Panel ) {

  const { id, collection } = page

  return openFields( page, fields.map( field => ({ cue, kind, field, reference: { id, collection } })), panel )

}
