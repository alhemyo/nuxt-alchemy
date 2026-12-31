import { openFile } from './pages'
import { readYaml } from './yaml'
import { TEXT_FIELD } from './published'
import { getUploadPath } from './uploads'
import { isMove } from './page-state'
import { getPath } from './collections'
import { getSlug, getMovedId, getPagePath } from './page-ids'
import { getFieldKind } from './definitions'
import { mergeTexts, describeChanges, describeSources } from './text-changes'
import { collections } from '#alchemy/collections'
import { findFieldSchema } from './schema'

import type { Draft, ContentPage, DocumentRef, ContentChange } from '../../types'

/** Tells whether a field holds Markdown: the text of a page, or a field of that type. */

export function isMarkdown({ field, collection }: DocumentRef & { field: string }) {

  const schema = collections.find( item => item.name === collection )?.schema

  return field === TEXT_FIELD || Boolean( schema && getFieldKind( findFieldSchema( schema, field )) === 'markdown' )

}

/** Shows only what changed of a long text, in plain words, in the list of drafts. */

export function describeDraft<T extends ContentChange>( draft: T ): T {

  if ( !isMarkdown( draft ))
    return draft

  const { after, before } = describeChanges( String( draft.base ?? '' ), String( draft.value ?? '' ))

  return { ...draft, base: draft.base === null ? null : before, value: draft.value === null ? null : after }

}

/**
 * Names a page that was added, deleted or moved, without the files it consists of.
 *
 * @param links Where links to a page that moves are changed too
 */

export function describePageDraft<T extends ContentChange>( draft: T, drafts: Draft[], links: ContentPage[] = []): T {

  if ( isMove( draft.value )) {

    const { to, from = getSlug( draft.id ) } = draft.value

    return { ...draft, base: null, value: { to, from, links, action: 'move', path: getPath({ ...draft, id: getMovedId( draft.id, to ) }) } }

  }

  const { action, source, sources = {} } = draft.value as { action: string, source?: string, sources?: Record<string, string> }

  const file   = openFile( draft.id, source ?? sources[draft.collection] ?? '' )
  const newest = drafts.find( item => item.id === draft.id && item.collection === draft.collection && item.field === 'title' )
  const title  = newest?.value ?? readYaml( file?.fields ?? '' )?.title

  return { ...draft, base: null, value: { action, title: String( title ?? getSlug( draft.id )), path: getPagePath( draft.id ) } }

}

/** Tells which image was deleted. */

export function describeImageDraft<T extends ContentChange>( draft: T ): T {

  return { ...draft, value: { action: 'delete', path: getUploadPath( draft.id ) } }

}

/** Combines a draft with a text that someone else changed since. */

export function mergeDraft({ base, value }: Pick<Draft, 'base' | 'value'>, current: string, prefer?: 'mine' | 'theirs' ) {

  const { text, conflicts } = mergeTexts( String( base ?? '' ), String( value ), current, prefer )

  return {
    text,
    parts: conflicts.length
      ? { mine: describeSources( conflicts.map( part => part.mine )), theirs: describeSources( conflicts.map( part => part.theirs )) }
      : undefined
  }

}
