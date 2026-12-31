import { createRecordStore } from '../../src/runtime/server/utils/records'
import { it, expect, describe } from 'vitest'
import { addChanges, tidyBundle, mergeBundles } from '../../src/runtime/server/utils/bundles'

import type { Bundle } from '../../src/runtime/server/utils/bundles'
import type { Records } from '../../src/runtime/server/utils/records'

const title = { id: 'home.yml', field: 'title', collection: 'home' }
const draft = ( value: string, editorName: string ) => ({ ...title, value, base: 'Old', updatedAt: 1, editorName, editorEmail: `${editorName}@example.com` })
const empty = (): Bundle => ({ done: [], entries: [] })

/** What a request sees that starts now. */

function open( ...bundles: Bundle[] ) {
  const records: Records = { files: new Map(), stored: mergeBundles( bundles ), changes: new Map(), isChanged: false }
  return { records, store: createRecordStore( records, async () => undefined ) }
}

const never = () => undefined
const read  = ( ...bundles: Bundle[] ) => open( ...bundles ).store.drafts.find( title )?.value

function write( value: string, own: Bundle, ...others: Bundle[] ) {
  const { store, records } = open( own, ...others )
  store.drafts.save( draft( value, 'ana' ))
  return records.changes
}

describe( 'what editors changed, each in a place of their own', () => {
  const ana = addChanges( empty(), [], write( 'Ana', empty()), never ).bundle

  it( 'shows the latest version of all of them', () => {
    const boris = addChanges( empty(), [ ana ], write( 'Boris', empty(), ana ), never ).bundle
    expect( read( ana, boris )).toBe( 'Boris' )
    expect( read( boris, ana )).toBe( 'Boris' )
  })

  it( 'asks when someone else changed the same meanwhile', () => {
    const changes = write( 'Boris', empty())
    const { bundle, waiting, conflicts } = addChanges( empty(), [ ana ], changes, never )
    expect( conflicts ).toMatchObject([{ mine: { value: 'Boris' }, theirs: { value: 'Ana' } }])
    expect( waiting ).toEqual( changes )
    expect( read( ana, bundle )).toBe( 'Ana' )
    const combined = addChanges( empty(), [ ana ], changes, ( mine, theirs ) => `${theirs.value} and ${mine.value}` )
    expect( combined.waiting.size ).toBe( 0 )
    expect( read( ana, combined.bundle )).toBe( 'Ana and Boris' )
  })

  it( 'keeps what a person wrote while an assistant changed the same', () => {
    const { store, records } = open( empty())
    store.drafts.save({ ...draft( 'Machine', 'boris' ), assistant: 'Claude' })
    const { bundle } = addChanges( empty(), [ ana ], records.changes, mine => mine.value )
    expect( open( ana, bundle ).store.drafts.find( title )).toMatchObject({ value: 'Machine', assistant: 'Claude', kept: { value: 'Ana', editorName: 'ana' } })
  })

  it( 'does not hide what an assistant wrote in the draft of a person', () => {
    const { store, records } = open( empty())
    store.drafts.save({ ...draft( 'Machine', 'ana' ), assistant: 'Claude' })
    const bot = addChanges( empty(), [], records.changes, never ).bundle
    const { bundle } = addChanges( empty(), [ bot ], write( 'Ana', empty()), ( mine, theirs ) => `${mine.value} and ${theirs.value}` )
    expect( open( bot, bundle ).store.drafts.find( title )).toMatchObject({ value: 'Ana and Machine', assistant: 'Claude', kept: { value: 'Ana', editorName: 'ana' } })
    const chosen = addChanges( empty(), [ bot ], write( 'Ana', empty()), mine => mine.value ).bundle
    expect( open( bot, chosen ).store.drafts.find( title )).not.toHaveProperty( 'assistant' )
  })

  it( 'takes a change once when its answer got lost, also when it went on', () => {
    const { store, records } = open()
    store.drafts.save( draft( 'One', 'ana' ))
    const { bundle } = addChanges( empty(), [], records.changes, never )
    expect( addChanges( bundle, [], records.changes, never ).bundle ).toEqual( bundle )
    store.drafts.save( draft( 'Two', 'ana' ))
    const next = addChanges( bundle, [], records.changes, never )
    expect( next.conflicts ).toEqual([])
    expect( read( next.bundle )).toBe( 'Two' )
    store.drafts.remove( title )
    expect( read( addChanges( bundle, [], records.changes, never ).bundle )).toBeUndefined()
  })

  it( 'removes what the editor saw, and nothing newer', () => {
    const { store, records } = open( ana )
    store.drafts.remove( title )
    const removed = addChanges( empty(), [ ana ], records.changes, never ).bundle
    expect( read( ana, removed )).toBeUndefined()
    const newer = addChanges( ana, [], write( 'Newer', ana ), never ).bundle
    expect( read( newer, addChanges( empty(), [ newer ], records.changes, never ).bundle )).toBe( 'Newer' )
  })

  it( 'forgets what no longer says anything', () => {
    const boris = addChanges( empty(), [ ana ], write( 'Boris', empty(), ana ), never ).bundle
    expect( tidyBundle( ana, [ boris ], () => false ).entries ).toEqual([])
    expect( tidyBundle( boris, [ ana ], () => false ).entries ).toEqual( boris.entries )
    expect( tidyBundle( boris, [ ana ], () => true ).entries ).toEqual([])
  })
})
