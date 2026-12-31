import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { collections } from '#alchemy/collections'
import { saveToFile } from '../../src/runtime/server/utils/content-files'
import { rm, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { it, expect, afterEach, beforeEach } from 'vitest'

let folder: string

const change = { id: 'home/home.yml', field: 'title', value: 'New', previous: 'Old', collection: 'home' }

function readContent() {
  return readFile( join( folder, 'home.yml' ), 'utf8' )
}

beforeEach( async () => {
  folder = await mkdtemp( join( tmpdir(), 'alchemy-' ))
  await writeFile( join( folder, 'home.yml' ), 'title: Old\nlead: Text\n' )
  const text = { type: 'string', maxLength: 10 }
  collections.splice( 0, Infinity, {
    name:    'home',
    schema:  { type: 'object', properties: { title: text, lead: text, count: { type: 'number' } } },
    sources: [{ cwd: folder, prefix: '', include: 'home.yml', exclude: [], folder: 'content' }]
  })
})

afterEach(() => rm( folder, { recursive: true }))

it( 'stores cleaned text and returns it', async () => {
  expect(( await saveToFile({ ...change, value: ' New\n text ' })).value ).toBe( 'New text' )
  expect( await readContent()).toBe( 'title: New text\nlead: Text\n' )
})

it( 'keeps both of two saves made at once', async () => {
  await Promise.all([ saveToFile( change ), saveToFile({ ...change, field: 'lead', previous: 'Text' })])
  expect( await readContent()).toBe( 'title: New\nlead: New\n' )
})

it.each([
  [ 'an unknown collection', { collection: 'other' }, 404 ],
  [ 'an unknown field', { field: 'nope' }, 400 ],
  [ 'text in a number field', { field: 'count' }, 422 ],
  [ 'text that is too long', { value: 'x'.repeat( 11 ) }, 422 ],
  [ 'a newer version in the file', { previous: 'Older' }, 409 ],
  [ 'a file outside the collection', { id: 'home/../home.yml' }, 404 ]
])( 'refuses %s and still accepts the next save', async ( _, override, statusCode ) => {
  await expect( saveToFile({ ...change, ...override })).rejects.toMatchObject({ statusCode })
  expect( await readContent()).toBe( 'title: Old\nlead: Text\n' )
  await saveToFile( change )
  expect( await readContent()).toContain( 'title: New' )
})
