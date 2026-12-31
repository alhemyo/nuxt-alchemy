import { isDeepStrictEqual } from 'node:util'

import type { DraftRef } from './draft-scope'
import type { PageTask, TodoPage, DocumentRef } from '../../types'

/** Lists the texts that aren't translated on the site as it is now, by document. */

export function findUntranslated( pages: TodoPage[] ) {

  return new Map( pages.map( page => [ getKey( page ), page.tasks.filter( task => task.kind === 'translate' ).flatMap( task => task.fields ) ]))

}

/**
 * Keeps what has to do with some drafts: what is wrong in the fields they change, and what is only wrong
 * because of them, such as a link to a page they delete.
 *
 * @param before What is left to do without them
 * @param after What is left to do with them
 */

export function findNewTasks( before: TodoPage[], after: TodoPage[], drafts: DraftRef[] ): TodoPage[] {

  const earlier = new Map( before.map( page => [ getKey( page ), page.tasks ]))

  const pages = after.map( page => {

    const known = earlier.get( getKey( page )) ?? []
    const own   = drafts.filter( draft => getKey( draft ) === getKey( page ))
    const tasks = page.tasks.filter( task => isChanged( task, own ) || !known.some( item => isDeepStrictEqual( item, task )))

    return { ...page, tasks }

  })

  return pages.filter( page => page.tasks.length )

}

/** A draft of a list holds everything in it. */

function isChanged({ fields }: PageTask, drafts: DraftRef[] ) {

  return drafts.some( draft => fields.some( field => field === draft.field || field.startsWith( `${draft.field}.` )))

}

export function getKey({ id, collection }: DocumentRef ) {

  return `${collection}/${id}`

}
