import { getLabel } from './values'

import type { PageTask, TodoPage } from '../types'

export interface TaskRow {
  page:   TodoPage
  task:   PageTask
  title:  string
  quote?: string
}

export interface TaskGroup {
  key:   string
  rows:  TaskRow[]
  title: string
}

/** Sorts what is left to do by page. Pages of a kind that nobody started to translate are one row. */

export function groupTasks( pages: TodoPage[] ): TaskGroup[] {

  const untouched = pages.filter( page => page.isUntouched )

  return [
    ...pages.filter( page => !page.isUntouched ).map( page => ({
      key:   `${page.collection}/${page.id}`,
      rows:  page.tasks.map( task => describeTask( page, task )),
      title: page.title || getLabel( page.name )
    })),
    ...[ ...new Set( untouched.map( page => page.collection )) ].map( collection => {
      const items = untouched.filter( page => page.collection === collection )
      return { key: collection, rows: [ describeUntouched( items ) ], title: getLabel( items[0]!.name ) }
    })
  ]

}

function describeTask( page: TodoPage, task: PageTask ): TaskRow {

  const { kind, quote, state, fields } = task

  if ( kind === 'fill' )
    return { page, task, quote, title: 'Fill in' }

  if ( kind === 'describe' )
    return { page, task, title: 'Describe the picture' }

  if ( kind === 'link' )
    return { page, task, title: 'Fix the link', quote: `${quote}, a page that ${state === 'hidden' ? 'is hidden' : 'was deleted'}` }

  return { page, task, quote, title: fields.length === 1 ? '1 text to translate' : `${fields.length} texts to translate` }

}

/** Opens the first one. The list then has one less. */

function describeUntouched( pages: TodoPage[] ): TaskRow {

  const page = pages[0]!
  const task = page.tasks.find( item => item.kind === 'translate' ) ?? page.tasks[0]!

  return {
    page,
    task,
    title: pages.length === 1 ? '1 page to translate' : `${pages.length} pages to translate`,
    quote: pages.map( item => item.title ).join( ', ' )
  }

}
