import { runWithDrafts, isInScope } from '../../src/runtime/server/utils/draft-scope'
import { findNewTasks, findUntranslated } from '../../src/runtime/server/utils/new-tasks'
import { it, expect, describe } from 'vitest'

import type { PageTask, TodoPage } from '../../src/runtime/types'

const page  = ( id: string, ...tasks: PageTask[] ): TodoPage => ({ id, tasks, name: 'news', collection: 'news' })
const fill  = ( field: string, quote = '[DAY]' ): PageTask => ({ quote, kind: 'fill', fields: [ field ] })
const draft = ( id: string, field: string, collection = 'news' ) => ({ id, field, collection })

describe( 'what is left to do in some drafts', () => {
  it( 'leaves out what was there before', () => {
    const before = [ page( 'a', fill( 'title' ), fill( 'body' )) ]
    expect( findNewTasks( before, before, [ draft( 'a', 'summary' ), draft( 'b', 'title' ), draft( 'a', 'title', 'home' ) ])).toEqual([])
  })
  it( 'has what is wrong in a field that changed, also when it was wrong already', () => {
    const before = [ page( 'a', fill( 'title' ), fill( 'body' )) ]
    expect( findNewTasks( before, before, [ draft( 'a', 'title' ) ])).toEqual([ page( 'a', fill( 'title' )) ])
  })
  it( 'has everything in a list that changed, but not in a field with a similar name', () => {
    const before = [ page( 'a', fill( 'team.x.name' ), fill( 'teamName' )) ]
    expect( findNewTasks( before, before, [ draft( 'a', 'team' ) ])).toEqual([ page( 'a', fill( 'team.x.name' )) ])
  })
  it( 'has what is only wrong because of them, on other pages too', () => {
    const link: PageTask = { kind: 'link', cue: '/news/a', state: 'deleted', fields: [ 'body' ] }
    expect( findNewTasks( [ page( 'b', fill( 'body' )) ], [ page( 'b', fill( 'body' ), link ) ], [ draft( 'a', '$page' ) ])).toEqual([ page( 'b', link ) ])
  })
  it( 'knows which texts nobody translated before', () => {
    const pages = [ page( 'a', fill( 'title' ), { kind: 'translate', fields: [ 'title', 'body' ] }) ]
    expect( findUntranslated( pages )).toEqual( new Map([[ 'news/a', [ 'title', 'body' ] ]]))
  })
})

describe( 'a look at some drafts', () => {
  it( 'only counts those, also when others look at the same time', async () => {
    const wait = () => new Promise( done => setTimeout( done, 5 ))
    const look = async () => {
      await wait()
      return [ 'title', 'body' ].filter( field => isInScope( draft( 'a', field )))
    }
    expect( await Promise.all([ runWithDrafts( [ draft( 'a', 'title' ) ], look ), look(), runWithDrafts( [], look ) ])).toEqual([ [ 'title' ], [ 'title', 'body' ], [] ])
  })
})
