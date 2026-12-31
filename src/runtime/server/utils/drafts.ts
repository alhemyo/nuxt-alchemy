import { getStore } from './store'
import { setStored, OTHER_FIELDS } from './published'
import { IMAGES } from './image-state'
import { isAsSeen } from './changes'
import { createError } from 'h3'
import { isInScope } from './draft-scope'
import { isFromText } from './generated'
import { collections } from '#alchemy/collections'
import { createConflict } from './lists'
import { isDeepStrictEqual } from 'node:util'
import { findItem, getField, setField } from '../../shared/fields'

import type { Editor } from './session'
import type { DraftRef } from './draft-scope'
import type { DraftMark, KeptDraft, StoredDraft } from './store'

import type {
  FieldValue,
  JsonSchema,
  DocumentRef,
  FieldChange,
  EditableCollection
} from '../../types'

/** Puts the drafts of a document in place of its published values. The original stays untouched. */

export function applyDrafts<T extends object>( document: T, reference: DocumentRef, collection: EditableCollection ) {

  const drafts = getStore().drafts.list({ id: reference.id, collection: reference.collection }).filter(({ field }) => !( OTHER_FIELDS as readonly string[] ).includes( field ))

  const result = structuredClone( document )

  for ( const draft of drafts.filter(({ field }) => isInScope({ ...reference, field })))
    setStored( result, draft.field, draft.value, collection )

  return result

}

/**
 * Changes a draft, or starts one. All editors share it.
 *
 * @param published What visitors see now, or null when there is nothing
 * @param change Gets what editors see now, and returns what they should see. May throw to refuse.
 * @param getMark Says whose draft it becomes, when that isn't the editor. Asked after the change.
 * @returns what editors see from now on
 */

export function updateDraft( reference: DraftRef, published: unknown, editor: Editor, change: ( current: unknown ) => unknown, getMark?: () => DraftMark | undefined ) {

  const { drafts, runTogether } = getStore()

  return runTogether(() => {

    const draft = drafts.find( reference )
    const value = change( draft ? draft.value : structuredClone( published ))

    const mark  = getMark?.()
    const kept  = mark ? mark.kept : editor.assistant ? findKept( draft ) : draft?.kept

    // Going back to what someone wrote gives it back to them

    if ( draft && kept && isDeepStrictEqual( value, kept.value )) {

      drafts.save( bringBack( draft, kept ))
      return value

    }

    // Nobody would see that their words are gone, as nothing is left in the list

    if ( editor.assistant && kept && isDeepStrictEqual( value, published ))
      throw createError({ statusCode: 409, message: 'Someone wrote something here that isn\'t published yet. Only a person can undo that.' })

    // Going back to what is published is the same as undoing the draft

    if ( isDeepStrictEqual( value, published )) {

      deleteDraft( reference )
      return value

    }

    // `base` stays as it was when the draft began. Publishing will need it to notice newer changes.

    drafts.save({ ...createDraft( reference, value, editor, kept ), ...mark, base: draft ? draft.base : published })

    return value

  })

}

/** Replaces one value, unless someone else changed it since the editor saw it. */

export function replaceValue( current: unknown, change: FieldChange, value: FieldValue | null, schema: JsonSchema ) {

  if ( !isAsSeen( schema, current, change.previous ) && !isFromText( change, current ))
    throw createConflict()

  return value

}

/**
 * Replaces one value in an item of a list.
 *
 * @param path Path inside the list, starting with the item: `k3x9.question`
 */

export function replaceItemValue( list: unknown[], path: string, change: FieldChange, value: FieldValue | null, schema: JsonSchema ) {

  const isGone = findItem( list, path.split( '.' )[0]! ) === -1

  if ( isGone )
    throw createConflict()

  replaceValue( getField( list, path ) ?? null, change, value, schema )
  setField( list, path, value === null && schema.isOptional ? undefined : value )

  return list

}

/**
 * Lists every draft, newest first.
 *
 * Those of content the project no longer has are left out, or one of them would keep everyone from publishing.
 * They stay in the store, in case it comes back.
 */

export function getDrafts() {

  return getStore().drafts.list()
    .filter( draft => draft.collection === IMAGES || collections.some( item => item.name === draft.collection ))
    .filter( isInScope )

}

/** Finds the pictures of editors, by email. */

export function getPictures() {

  return new Map( getStore().accounts.list().filter( account => account.picture ).map(({ email, picture }) => [ email, picture ]))

}

/** Finds the draft of one field. */

export function findDraft( reference: DraftRef ) {

  return isInScope( reference ) ? getStore().drafts.find( reference ) : undefined

}

/** Adds a draft that has no earlier value, such as a new page. Refuses when there is one already. */

export function addDraft( reference: DraftRef, value: unknown, editor: Editor ) {

  const isAdded = getStore().drafts.add( createDraft( reference, value, editor ))

  // Someone else did the same in this very moment

  if ( !isAdded )
    throw createConflict()

}

export function deleteDraft({ id, field, collection }: DraftRef ) {

  getStore().drafts.remove({ id, field, collection })

}

/** Describes a change of something that had no value until now. */

function createDraft({ id, field, collection }: DraftRef, value: unknown, { name, email, assistant }: Editor, kept?: KeptDraft ): StoredDraft {

  return {
    id,
    field,
    value,
    base:        null,
    collection,
    updatedAt:   Date.now(),
    editorName:  name,
    editorEmail: email,
    ...kept && { kept },
    ...assistant && { assistant }
  }

}

// ---- [ ASSISTANTS ]

/** A person and an assistant can take turns. More of their versions than this are of no use, and take space. */

const MAX_KEPT = 10

/** Finds what a person wrote, before an assistant changes it. What another assistant wrote isn't kept. */

export function findKept( draft: StoredDraft | undefined ): KeptDraft | undefined {

  if ( !draft || draft.assistant )
    return draft?.kept

  const { kept, value, updatedAt, editorName, editorEmail } = draft

  return shorten({ kept, value, updatedAt, editorName, editorEmail }, MAX_KEPT )

}

function shorten({ kept, ...draft }: KeptDraft, count: number ): KeptDraft {

  return kept && count > 1 ? { ...draft, kept: shorten( kept, count - 1 ) } : draft

}

function bringBack({ id, base, field, collection }: StoredDraft, kept: KeptDraft ): StoredDraft {

  return { id, base, field, collection, ...kept }

}

/** Undoes one draft. The one of a person that an assistant changed shows again. */

export function undoDraft( draft: StoredDraft ) {

  let { kept } = draft

  // It may be on the site by now

  while ( kept && isDeepStrictEqual( kept.value, draft.base ))
    kept = kept.kept

  if ( kept )
    getStore().drafts.save( bringBack( draft, kept ))
  else
    deleteDraft( draft )

}
