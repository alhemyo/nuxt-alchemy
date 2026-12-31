import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'
import { noteCall, MAX_CALLS, assertRoom, MAX_WAITING } from '../../src/runtime/server/utils/assistant-limits'

import type { StoredDraft } from '../../src/runtime/server/utils/store'

const drafts = vi.hoisted(() => ({ list: [] as StoredDraft[] }))

vi.mock( '../../src/runtime/server/utils/drafts', () => ({ getDrafts: () => drafts.list }))

const ANA   = 'ana@example.com'
const draft = ( field: string, other: Partial<StoredDraft> = {}) => ({ id: 'home.yml', field, collection: 'home', editorEmail: ANA, assistant: 'Claude', ...other }) as StoredDraft

beforeEach(() => { vi.useFakeTimers({ toFake: [ 'Date' ] }) })
afterEach(() => { vi.useRealTimers() })

describe( 'an assistant that does too much', () => {
  it( 'has to wait after many calls in one hour, without holding up others', () => {
    for ( let count = 0; count < MAX_CALLS; count++ )
      noteCall( ANA )
    expect(() => noteCall( ANA )).toThrow( 'Go on in 60 minutes' )
    expect(() => noteCall( 'boris@example.com' )).not.toThrow()
    vi.setSystemTime( Date.now() + 60 * 60 * 1000 + 1 )
    expect(() => noteCall( ANA )).not.toThrow()
  })
  it( 'can not fill the list without end, but can go on with what is there', () => {
    drafts.list = [ draft( 'faq' ), ...Array.from({ length: MAX_WAITING - 1 }, ( _, index ) => draft( `f${index}` )) ]
    expect(() => assertRoom( ANA, draft( 'new' ))).toThrow( `${MAX_WAITING} changes wait` )
    expect(() => assertRoom( ANA, draft( 'f1' ))).not.toThrow()
    expect(() => assertRoom( ANA, draft( 'faq.item-1.answer' ))).not.toThrow()
    expect(() => assertRoom( ANA, draft( 'f', { collection: 'other' }))).toThrow()
    // What people wrote doesn't count
    drafts.list = drafts.list.map( item => ({ ...item, assistant: undefined }))
    expect(() => assertRoom( ANA, draft( 'new' ))).not.toThrow()
  })
})
