import { shownFields } from '../shared/shown'
import { ref, computed } from 'vue'
import { definitions, getDefinition } from './state'

import type { Finding, CheckGroup } from '../types'

/** What the check says about the project. Only there while someone develops the site. */

const project = ref<CheckGroup[]>([])

/** Asks for the project's part. An earlier answer is good enough, unless someone wants to know now. */

export async function loadSiteCheck( again = false ) {

  project.value = await $fetch<CheckGroup[]>( '/api/_alchemy/site-check', { query: again ? { again } : {} })

}

/** Fields the open page names, and that nobody can edit. Visitors see their value, if there is one. */

const unknownFields = computed(() => {

  const unknown = [ ...shownFields.values() ].flatMap(({ fields, collection }) => {

    // A collection that Alchemy doesn't edit has no fields at all, on purpose

    if ( !definitions.value[collection] )
      return []

    return fields.filter( field => field !== 'body' && !getDefinition( collection, field )).map( field => `"${field}" of "${collection}"` )

  })

  return [ ...new Set( unknown ) ]

})

export const siteCheck = computed<CheckGroup[]>(() => {

  const findings = unknownFields.value.map(( name ): Finding => ({ mark: '✗', text: `${name} can't be edited. It isn't in content.config.ts, or has a type without a control.` }))

  return [ ...findings.length ? [ { title: 'This page', findings } ] : [], ...project.value ]

})

/** What is still open in a group. A reminder only counts beside something else. */

export function getOpen({ findings }: CheckGroup ) {

  const open = findings.filter( finding => finding.mark !== '✓' )

  return open.some( finding => !finding.isReminder ) ? open : []

}

/** Whether something is wrong that was working, or was meant to. */

export const needsLook  = computed(() => siteCheck.value.some( group => getOpen( group ).some( finding => !finding.canWait )))

export const needsSetup = computed(() => siteCheck.value.some( group => getOpen( group ).some( finding => finding.needsSetup )))
