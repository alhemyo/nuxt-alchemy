import { hideMarks, lightUpMarks } from '../../src/runtime/editor/marks'
import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

vi.mock( '../../src/runtime/editor/steps', () => ({ waitFor: async ( find: () => unknown ) => find() ?? undefined }))

describe( 'lighting up what can be changed', () => {
  const cancel  = vi.fn()
  const animate = vi.fn(() => ({ cancel }))

  function openPage({ hasFields = true, isStill = false } = {}) {
    vi.stubGlobal( 'window', { matchMedia: () => ({ matches: isStill }) })
    vi.stubGlobal( 'document', { documentElement: { animate }, querySelector: () => hasFields ? {} : null })
  }

  beforeEach(() => vi.clearAllMocks())

  afterEach(() => {
    hideMarks()
    vi.unstubAllGlobals()
  })

  it( 'starts bright and ends with the faint line', async () => {
    openPage()
    await lightUpMarks()
    const [ steps ] = animate.mock.calls[0] as unknown as [ Record<string, string>[] ]
    expect( steps.map( step => step['--al-light'] )).toEqual([ '100%', '100%', '40%' ])
  })

  it( 'does nothing without fields, or for people who asked for less motion', async () => {
    openPage({ hasFields: false })
    await lightUpMarks()
    openPage({ isStill: true })
    await lightUpMarks()
    expect( animate ).not.toHaveBeenCalled()
  })

  it( 'stops when editing ends', async () => {
    openPage()
    await lightUpMarks()
    hideMarks()
    expect( cancel ).toHaveBeenCalledOnce()
  })

  it( 'does not start when editing ended meanwhile', async () => {
    openPage()
    const waiting = lightUpMarks()
    hideMarks()
    await waiting
    expect( animate ).not.toHaveBeenCalled()
  })
})
