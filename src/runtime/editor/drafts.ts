import { ref, computed } from 'vue'
import { hasAssistants } from './assistants'
import { refreshContent } from './content'
import { hasUnsent, onConflict, sendUnsent } from './unsent'
import { getPageChange } from './changes'
import { goTo, deletePage, findLocale, isPageDraft, isCurrentPage } from './pages'
import { editor, settle, hasUnsaved, reportSave, runPending } from './state'
import { readPicks, findPicked, pickDrafts, storePicks, forgetPicks, getDraftKey } from './picks'

import type { Draft, PageInfo, PublishIssue, PublishRequest } from '../types'

export type Choice = 'mine' | 'theirs'

/** Everything that is saved but not published, newest first. */

export const drafts  = ref<Draft[]>([])

/** Why drafts couldn't be published, by draft. */

export const issues  = ref<Record<string, PublishIssue>>({})

/** Which version to keep, for drafts that someone else changed too. */

export const choices = ref<Record<string, Choice>>({})

/** What the editor says about the next publication. Kept until it is on the site. */

export const publishMessage = ref( '' )

const picks = ref( readPicks())

/** The drafts that Publish puts on the site. The others stay drafts. */

export const picked = computed(() => findPicked( drafts.value, picks.value ))

export function setPicked( chosen: Draft[], isPicked: boolean ) {

  // A picture can be deleted together with the change that replaced it, so what was wrong may be fine now

  issues.value = Object.fromEntries( Object.entries( issues.value ).filter(([ , issue ]) => isConflict( issue )))

  picks.value = pickDrafts( chosen, isPicked, drafts.value, picks.value )
  storePicks( picks.value )

}

/** Tells whether an issue is about two versions, so the editor can settle it. */

export function isConflict( issue: PublishIssue | undefined ) {

  return issue !== undefined && 'theirs' in issue

}

export async function loadDrafts() {

  if ( !editor.value )
    return

  drafts.value = await $fetch<Draft[]>( '/api/_alchemy/drafts' )
  forgetSettled()
  picks.value  = forgetPicks( drafts.value, picks.value )

  storePicks( picks.value )

}

/**
 * Sends what waits in this browser, before others have to see it.
 *
 * @returns false when that isn't done, or when a version has to be chosen first
 */

export async function sendDrafts() {

  if ( !hasUnsent())
    return true

  const chosen = drafts.value.flatMap( draft => {
    const { id, field, choice, theirs, collection } = createRequest( draft )
    return choice ? [{ id, field, choice, theirs, collection }] : []
  })

  const isSent = await sendUnsent( chosen )

  await loadDrafts()

  return isSent

}

/** Someone else changed the same at the same time. The list asks which version stays. */

onConflict( found => {

  for ( const issue of found ) {
    issues.value[getDraftKey( issue )] = issue
    delete choices.value[getDraftKey( issue )]
  }

})

/** Without its draft, there is nothing left to choose. */

function forgetSettled() {

  const keys = drafts.value.map( getDraftKey )

  Object.keys( issues.value ).filter( key => !keys.includes( key )).forEach( forgetIssue )

}

export async function undoDraft( draft: Draft ) {

  const { id, field, collection } = draft

  try {

    await runPending( async () => {
      await $fetch( '/api/_alchemy/draft', { method: 'DELETE', body: { id, field, collection } })
      await Promise.all([ loadDrafts(), refreshContent() ])
    })

    forgetIssue( getDraftKey( draft ))
    reportSave( 'idle' )

  }
  catch {

    reportSave( 'error', 'Couldn\'t undo this.', { run: () => undoDraft( draft ), label: 'Try again' })

  }

}

/**
 * Puts the picked drafts on the site, for everyone.
 *
 * @returns whether they are there now
 */

export async function publishDrafts() {

  await settle()

  if ( hasUnsaved() || !picked.value.length || !publishMessage.value.trim())
    return false

  reportSave( 'saving', 'Publishing…' )

  const move = picked.value.map( draft => isCurrentPage( draft ) ? getPageChange( draft ) : undefined ).find( change => change?.action === 'move' )

  try {

    await runPending(() => $fetch( '/api/_alchemy/publish', { method: 'POST', body: { drafts: picked.value.map( createRequest ), message: publishMessage.value } }))

    issues.value         = {}
    choices.value        = {}
    publishMessage.value = ''

    // The open page is at another address now

    if ( move )
      await goTo( move.path, findLocale(), true )

    await Promise.all([ loadDrafts(), refreshContent() ])
    reportSave( 'saved', 'Published' )

    return true

  }
  catch ( error ) {

    const { data } = error as { data?: { message?: string, data?: { issues?: PublishIssue[] } } }

    // An earlier choice was about a version that may have changed since

    issues.value  = Object.fromEntries(( data?.data?.issues ?? []).map( issue => [ getDraftKey( issue ), issue ]))
    choices.value = {}

    await loadDrafts().catch(() => undefined )

    // The form asks which version stays, so nothing else has to

    const isAsked = drafts.value.some( draft => isConflict( issues.value[getDraftKey( draft )] ))

    reportSave( isAsked ? 'idle' : 'error', isAsked ? '' : data?.message ?? 'Publishing didn\'t finish. Try again in a moment.' )

    return false

  }

}

/** Takes back everything that an assistant did, as the list shows it. What a person wrote before shows again. */

export async function undoAll( chosen: Draft[] ) {

  try {

    await runPending( async () => {
      await $fetch( '/api/_alchemy/drafts', { method: 'DELETE', body: { drafts: chosen.map(({ id, field, updatedAt, collection }) => ({ id, field, updatedAt, collection })) } })
      await Promise.all([ loadDrafts(), refreshContent() ])
    })

    chosen.map( getDraftKey ).forEach( forgetIssue )
    reportSave( 'idle' )

  }
  catch {

    reportSave( 'error', 'Couldn\'t undo this.', { run: () => undoAll( chosen ), label: 'Try again' })

  }

}

/** An assistant works in another window. Whoever comes back from there sees what it did. */

export async function followAssistants() {

  if ( !hasAssistants.value || document.hidden )
    return

  const getState = () => JSON.stringify( drafts.value.map( draft => [ getDraftKey( draft ), draft.updatedAt ]))
  const before   = getState()

  await loadDrafts()

  // A page in the middle of being edited stays as it is

  if ( before !== getState() && !hasUnsaved())
    await refreshContent()

}

function createRequest( draft: Draft ): PublishRequest {

  const { id, field, updatedAt, collection } = draft

  const key    = getDraftKey( draft )
  const choice = choices.value[key]

  return { id, field, updatedAt, collection, ...choice && { choice, theirs: issues.value[key]?.theirs } }

}

function forgetIssue( key: string ) {

  delete issues.value[key]
  delete choices.value[key]

}

/** Removes a page, and offers to bring it back while that is possible. */

export async function removePage( page: PageInfo ) {

  await deletePage( page )
  await loadDrafts()

  const draft = drafts.value.find( item => isPageDraft( item, page ))

  if ( draft )
    reportSave( 'saved', 'Removed', { run: () => undoDraft( draft ), label: 'Undo' })

}
