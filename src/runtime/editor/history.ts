import { isFileName } from '../shared/files'
import { loadDrafts } from './drafts'
import { refreshContent } from './content'
import { reportSave, runPending } from './state'

import type { HistoryEntry, HistoryChange } from '../types'

interface HistoryPage {
  /** Where older versions start. Missing after the first one ever. */
  next?:   number
  entries: HistoryEntry[]
}

export function loadHistory( page: number ) {

  return $fetch<HistoryPage>( '/api/_alchemy/history', { query: { page } })

}

export function loadChanges( version: string ) {

  return $fetch<HistoryChange[]>( '/api/_alchemy/changes', { query: { version } })

}

/** Tells whether undoing a change has an effect. */

export function canRestore({ state }: HistoryChange ) {

  return state === undefined || state === 'changed'

}

/**
 * Undoes changes of an earlier version. They become drafts, so nothing is on the site yet.
 *
 * @param isConfirmed Whether the editor knows that something newer gets lost
 */

export async function restoreChanges( version: string, changes: HistoryChange[], isConfirmed: boolean ) {

  const body = { version, changes: changes.map(({ id, field, collection }) => ({ id, field, collection })), isConfirmed }

  reportSave( 'saving' )

  try {

    await runPending( async () => {
      await $fetch( '/api/_alchemy/restore', { method: 'POST', body })
      await Promise.all([ loadDrafts(), refreshContent() ])
    })

    // Without a page that shows it, a picture or file has nothing to publish

    const isUpload = changes.every( change => change.field === '$image' )
    const word     = changes.some( change => isFileName( change.id )) ? 'file' : 'picture'

    reportSave( 'saved', isUpload ? `The ${word} is back in your ${word}s` : 'Undone. Publish to update the site.' )

  }
  catch ( error ) {

    reportSave( 'error', ( error as { data?: { message?: string } }).data?.message ?? 'Couldn\'t undo this. Try again in a moment.' )

  }

}

/** Says when something was published, in as few words as possible, and by the clock of whoever reads it. */

export function describeMoment( moment: number, now = Date.now()) {

  const time  = new Date( moment ).toLocaleTimeString( 'en-GB', { hour: '2-digit', minute: '2-digit' })
  const days  = [ moment, now, now - 86_400_000 ].map( day => new Date( day ).toLocaleDateString( 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }))
  const [ day, today, yesterday ] = days as [ string, string, string ]

  if ( day === today )
    return `Today, ${time}`

  if ( day === yesterday )
    return `Yesterday, ${time}`

  // The year only matters when it is another one

  return day.slice( -4 ) === today.slice( -4 ) ? `${day.slice( 0, -5 )}, ${time}` : day

}
