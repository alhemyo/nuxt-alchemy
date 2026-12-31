import { it, expect, describe } from 'vitest'
import { findPicked, pickDrafts, forgetPicks, groupByEditor, describeOwner } from '../../src/runtime/editor/picks'

import type { Draft } from '../../src/runtime/types'

const PAGE = { id: 'news/bread.md', collection: 'news' }

function draft( field: string, other: Partial<Draft> = {}): Draft {
  return { id: 'home/home.yml', field, base: null, value: '', isOwn: true, updatedAt: 1, collection: 'home', editorName: 'Ana', ...other }
}

const boris = { isOwn: false, editorName: 'Boris' }
const names = ( drafts: Draft[] ) => drafts.map( item => `${item.collection}.${item.field}` )

describe( 'sections', () => {
  it( 'start with the editor\'s own drafts, also when someone else has the same name', () => {
    const drafts = [ draft( 'a', boris ), draft( 'b', { isOwn: false }), draft( 'c' ), draft( 'd', boris ) ]
    expect( groupByEditor( drafts ).map( item => [ item.isOwn, item.name, names( item.drafts ) ])).toEqual([
      [ true, 'Ana', [ 'home.c' ]], [ false, 'Boris', [ 'home.a', 'home.d' ]], [ false, 'Ana', [ 'home.b' ]]
    ])
    // An assistant has its own place, right after its editor
    const helped = groupByEditor([ draft( 'a', { ...boris, assistantName: 'Claude' }), draft( 'b', { assistantName: 'Claude' }), draft( 'c' ), draft( 'd', { assistantName: 'ChatGPT' }) ])
    expect( helped.map( item => [ describeOwner( item ), names( item.drafts ) ])).toEqual([ [ 'Yours', [ 'home.c' ]], [ 'Your assistant', [ 'home.b', 'home.d' ]], [ 'Boris\'s assistant', [ 'home.a' ]] ])
    // Two others with one name can still be told apart by their pictures
    expect( groupByEditor([ draft( 'a', boris ), draft( 'b', { ...boris, editorPicture: 'b.png' }) ])).toHaveLength( 2 )
  })
})

describe( 'picked drafts', () => {
  it( 'are the editor\'s own, until they choose', () => {
    const drafts = [ draft( 'a' ), draft( 'b' ), draft( 'c', boris ) ]
    expect( names( findPicked( drafts, {}))).toEqual([ 'home.a', 'home.b' ])
    const picks = pickDrafts([ drafts[2]! ], true, drafts, pickDrafts([ drafts[0]! ], false, drafts, {}))
    expect( names( findPicked( drafts, picks ))).toEqual([ 'home.b', 'home.c' ])
  })
  it( 'have to be looked at again when someone else changed them since', () => {
    const drafts = [ draft( 'a' ), draft( 'b', boris ) ]
    const picks  = pickDrafts( drafts, true, drafts, {})
    const later  = drafts.map( item => ({ ...item, updatedAt: 2 }))
    expect( names( findPicked( drafts, picks ))).toEqual([ 'home.a', 'home.b' ])
    expect( names( findPicked( later, picks ))).toEqual([ 'home.a' ])
  })
  it( 'stay left out when they change, until they are gone', () => {
    const drafts = [ draft( 'a' ) ]
    const picks  = pickDrafts( drafts, false, drafts, {})
    const later  = [ draft( 'a', { updatedAt: 2 }) ]
    expect( findPicked( later, forgetPicks( later, picks ))).toEqual([])
    expect( forgetPicks([], picks )).toEqual({})
  })
  it( 'keep a new page and its texts together, but not its translations', () => {
    const page   = draft( '$page', PAGE )
    const title  = draft( 'title', { ...PAGE, ...boris, newPage: PAGE })
    const mk     = draft( 'title', { id: 'mk/news/bread.md', collection: 'news_mk', newPage: PAGE })
    const drafts = [ title, page, mk ]
    expect( findPicked( drafts, {})).toHaveLength( 3 )
    expect( names( findPicked( drafts, pickDrafts([ mk ], false, drafts, {})))).toEqual([ 'news.title', 'news.$page' ])
    const none = pickDrafts([ title ], false, drafts, {})
    expect( findPicked( drafts, none )).toEqual([])
    expect( findPicked( drafts, pickDrafts([ mk ], true, drafts, none ))).toHaveLength( 3 )
  })
  it( 'need no page that is published already', () => {
    const drafts = [ draft( 'title', PAGE ) ]
    expect( findPicked( drafts, {})).toHaveLength( 1 )
  })
})
