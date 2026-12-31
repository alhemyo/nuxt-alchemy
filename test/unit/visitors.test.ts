import { refresh, createState, refreshLater } from '../../src/runtime/server/utils/github-store'
import { it, vi, expect, afterEach, beforeEach } from 'vitest'

const { listRefs } = vi.hoisted(() => ({ listRefs: vi.fn() }))

vi.mock( '#imports', () => ({ useRuntimeConfig: () => ({ alchemy: { secret: 'key', github: { appId: '1', privateKey: 'key', repository: 'acme/bakery' } } }) }))
vi.mock( '../../src/runtime/server/utils/github', async original => ({ ...await original<object>(), listRefs }))

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

// Every test starts later than the one before, as what is known about GitHub outlives them

let now = Date.now()

/** Starts with an answer from GitHub that is older than visitors should see. */

async function getOld() {
  vi.setSystemTime( now += 60_000 )
  listRefs.mockReset().mockResolvedValue({ etag: 'a', refs: [] })
  await refresh( createState())
  vi.setSystemTime( now += 60_000 )
  return listRefs.mock.calls.length
}

/** Tells whether a visitor has their page after some time. */

async function isServed( isPaused: boolean, time: number ) {
  const state  = createState()
  let isReady  = false
  void refreshLater( state, 10_000, isPaused ).then(() => { isReady = true })
  await vi.advanceTimersByTimeAsync( time )
  if ( isReady )
    expect( state.records.stored.size ).toBe( 0 )
  return isReady
}

it( 'shows the build when GitHub takes too long after a start', async () => {
  listRefs.mockReset().mockReturnValue( new Promise( done => setTimeout( done, 9000, { etag: '', refs: [] })))
  const state = createState()
  let isReady = false
  void refreshLater( state, 10_000, true ).then(() => { isReady = true })
  await vi.advanceTimersByTimeAsync( 2900 )
  expect( isReady ).toBe( false )
  await vi.advanceTimersByTimeAsync( 200 )
  expect( isReady ).toBe( true )
  expect(() => state.records.stored ).toThrow( 'GitHub doesn' )
  await vi.advanceTimersByTimeAsync( 9000 )
})

it( 'looks for news after a page is served, where a server keeps running', async () => {
  const count = await getOld()
  listRefs.mockReturnValue( new Promise( done => setTimeout( done, 500, undefined )))
  expect( await isServed( false, 0 )).toBe( true )
  expect( listRefs ).toHaveBeenCalledTimes( count + 1 )
  await vi.advanceTimersByTimeAsync( 500 )
})

it( 'waits for news where everything stops after a page is served, but not for long', async () => {
  await getOld()
  listRefs.mockReturnValue( new Promise( done => setTimeout( done, 500, undefined )))
  expect( await isServed( true, 400 )).toBe( false )
  await vi.advanceTimersByTimeAsync( 200 )
  await getOld()
  listRefs.mockReturnValue( new Promise( done => setTimeout( done, 9000, undefined )))
  expect( await isServed( true, 2900 )).toBe( false )
  await vi.advanceTimersByTimeAsync( 9000 )
  await getOld()
  listRefs.mockReturnValue( new Promise( done => setTimeout( done, 9000, undefined )))
  expect( await isServed( true, 3100 )).toBe( true )
  await vi.advanceTimersByTimeAsync( 9000 )
})
