import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { getStore } from '../../src/runtime/server/utils/store'
import { createState } from '../../src/runtime/server/utils/github-store'
import { getDatabase } from '../../src/runtime/server/utils/database'
import { rmSync, mkdtempSync } from 'node:fs'
import { it, vi, expect, afterAll, describe } from 'vitest'

const folder = vi.hoisted(() => ({ path: '' }))

folder.path = mkdtempSync( join( tmpdir(), 'alchemy-' ))

vi.mock( '#imports', () => ({ useRuntimeConfig: () => ({ alchemy: { secret: 'key', github: { appId: '1', privateKey: 'key', repository: 'acme/bakery' }, database: join( folder.path, 'alchemy.sqlite' ) } }) }))

afterAll(() => {
  getDatabase().close()
  rmSync( folder.path, { recursive: true })
})

const lead   = { id: 'home.yml', field: 'lead', collection: 'home' }
const title  = { id: 'home.yml', field: 'title', collection: 'home' }
const editor = { editorName: 'Ana', editorEmail: 'ana@example.com' }

function getGitHubStore() {
  const state = createState()
  state.records.stored = new Map()
  return state.store
}

describe.each([ [ 'the database', getStore() ], [ 'GitHub', getGitHubStore() ] ])( 'what a store has to do: %s', ( name, store ) => {
  it( 'keeps drafts, with their types', () => {
    const { drafts } = store
    expect( drafts.add({ ...title, ...editor, base: null, value: 12, updatedAt: 1 })).toBe( true )
    expect( drafts.add({ ...title, ...editor, base: null, value: 13, updatedAt: 2 })).toBe( false )
    drafts.save({ ...lead, ...editor, base: 'Old', value: [ 'photo.webp' ], updatedAt: 3 })
    expect( drafts.list().map( draft => draft.value )).toEqual([[ 'photo.webp' ], 12 ])
    expect( drafts.find( title )).toEqual({ ...title, ...editor, base: null, value: 12, updatedAt: 1 })
    expect( drafts.list({ field: 'lead' })).toHaveLength( 1 )
    expect( drafts.list({ containing: 'photo.webp' })).toMatchObject([ lead ])
    drafts.save({ ...title, ...editor, base: 12, value: '12', updatedAt: 4 })
    expect( drafts.find( title )).toMatchObject({ base: 12, value: '12' })
    const assistant = 'Claude'
    const kept      = { ...editor, value: 'kept.webp', updatedAt: 1, kept: { ...editor, value: 'older', updatedAt: 0 } }
    drafts.save({ ...title, ...editor, base: 12, value: 13, updatedAt: 5, kept, assistant })
    expect( drafts.find( title )).toEqual({ ...title, ...editor, base: 12, value: 13, updatedAt: 5, kept, assistant })
    expect( drafts.list({ containing: 'kept.webp' })).toHaveLength( 1 )
    drafts.save({ ...title, ...editor, base: 12, value: '12', updatedAt: 4 })
    expect( drafts.find( title )).not.toHaveProperty( 'assistant' )
  })
  it( 'removes a draft only as it was seen, and moves the rest', () => {
    const { drafts } = store
    expect( drafts.remove({ ...title, updatedAt: 1 })).toBe( 0 )
    expect( drafts.remove({ ...title, updatedAt: 4 })).toBe( 1 )
    drafts.move( lead, 'start.yml' )
    expect( drafts.find( lead )).toBeUndefined()
    expect( drafts.remove({ id: 'start.yml', collection: 'home' })).toBe( 1 )
    expect( drafts.list()).toEqual([])
  })
  it( 'takes everything back when one step fails', () => {
    const { drafts, runTogether } = store
    expect(() => runTogether(() => {
      drafts.save({ ...title, ...editor, base: null, value: 'New', updatedAt: 1 })
      throw new Error( 'refused' )
    })).toThrow( 'refused' )
    expect( drafts.find( title )).toBeUndefined()
    expect( runTogether(() => 'done' )).toBe( 'done' )
  })
  it( 'keeps published values and files until a build has them', async () => {
    const { uploads, versions, published } = store
    uploads.add({ name: 'a.webp', data: new Uint8Array([ 1, 2 ]), ...editor })
    expect( uploads.find( 'a.webp' )).toMatchObject({ version: '' })
    expect([ ...( await uploads.read( 'a.webp' ))! ]).toEqual([ 1, 2 ])
    expect( await uploads.read( 'b.webp' )).toBeUndefined()
    expect( versions.list()).toEqual([])
    uploads.publish( 'a.webp', 'one' )
    published.add({ ...title, value: null, version: 'one', superseded: [ 'Old', 0 ] })
    published.add({ ...lead, value: 'Lead', version: 'two', superseded: [] })
    expect( published.list({ id: title.id, collection: 'home', field: 'title' })).toEqual([{ ...title, value: null, version: 'one', superseded: [ 'Old', 0 ] }])
    published.remove({ ...lead, value: 'Newer' })
    expect( versions.list().sort()).toEqual([ 'one', 'two' ])
    versions.forget( 'one' )
    expect( uploads.list()).toEqual([])
    expect( published.list()).toMatchObject([ lead ])
    published.remove({ ...lead, value: 'Lead' })
    expect( published.list()).toEqual([])
  })
  it( 'knows who is signed in, who published and who shares a link', () => {
    const { accounts, previews, sessions, publications } = store
    const session = { name: 'Ana', email: 'ana@example.com', picture: '', expiresAt: Date.now() + 1000 }
    const [ token, ended ] = [ sessions.start( session ), sessions.start({ ...session, expiresAt: 1 }) ]
    expect([ sessions.find( token ), sessions.find( ended ), sessions.find( 'other' ) ]).toEqual([ session, undefined, undefined ])
    sessions.remove( token )
    // A sealed cookie only ends when it is deleted
    if ( name === 'the database' )
      expect( sessions.find( token )).toBeUndefined()
    accounts.save({ email: 'ana@example.com', picture: '', googleId: '1' })
    accounts.save({ email: 'ana@example.com', picture: 'a.png', googleId: '1', githubId: '2' })
    expect( accounts.list()).toEqual([ accounts.find( 'ana@example.com' ) ])
    expect( accounts.find( 'ana@example.com' )).toEqual({ email: 'ana@example.com', picture: 'a.png', googleId: '1', githubId: '2' })
    previews.add({ key: 'key', expiresAt: 1, editorEmail: 'ana@example.com' })
    expect( previews.findOf( 'ana@example.com' )).toEqual( previews.find( 'key' ))
    previews.removeExpired()
    expect( previews.find( 'key' )).toBeUndefined()
    publications.add({ ...editor, changes: [ title ], version: 'one', publishedAt: 1 })
    expect( publications.find( 'one' )).toEqual({ ...editor, changes: [ title ], version: 'one', publishedAt: 1 })
  })
  it( 'keeps the connections of each editor until they end', () => {
    const { connections } = store
    const connection = { id: 'one', name: 'Helper', usedAt: 1, clientId: 'https://assistant.example/client.json', resource: 'https://acme.example/alchemy/assistant', expiresAt: Date.now() + 1000, tokens: [], ...editor }
    connections.save( connection )
    connections.save({ ...connection, id: 'two', editorEmail: 'boris@example.com', expiresAt: 1 })
    connections.save({ ...connection, usedAt: 2 })
    expect( connections.list( 'ana@example.com' )).toEqual([{ ...connection, usedAt: 2 }])
    expect( connections.find( 'two' )).toMatchObject({ editorEmail: 'boris@example.com' })
    connections.removeExpired()
    expect( connections.find( 'two' )).toBeUndefined()
    connections.remove( connection )
    expect( connections.find( 'one' )).toBeUndefined()
  })
})
