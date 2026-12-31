import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createMemory } from '../../src/runtime/server/utils/memory'
import { rm, stat, mkdtemp } from 'node:fs/promises'
import { it, expect, describe, afterAll, beforeAll } from 'vitest'

let folder: string

beforeAll( async () => {
  folder = await mkdtemp( join( tmpdir(), 'alchemy-' ))
})

afterAll(() => rm( folder, { recursive: true }))

describe.each([ 'memory', 'file' ])( 'things remembered in a %s', kind => {
  const create = () => createMemory<{ value: number }>( 2, kind === 'file' ? () => join( folder, 'new/undo.json' ) : undefined )
  it( 'are found until they are taken, and only the last few', () => {
    const memory = create()
    const keys   = [ 1, 2, 3 ].map( value => memory.add({ value }))
    expect( keys.map( key => memory.find( key )?.value )).toEqual([ undefined, 2, 3 ])
    expect( memory.take( keys[1]! )).toEqual({ value: 2 })
    expect( memory.take( keys[1]! )).toBeUndefined()
    expect( memory.find( keys[2]! )).toEqual({ value: 3 })
  })
  it( 'survive a restart only in a file', async () => {
    const key = create().add({ value: 4 })
    expect( create().take( key )).toEqual( kind === 'file' ? { value: 4 } : undefined )
    if ( kind === 'file' )
      expect(( await stat( join( folder, 'new/undo.json' ))).mode & 0o777 ).toBe( 0o600 )
  })
})
