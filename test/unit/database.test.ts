import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { rmSync, mkdtempSync } from 'node:fs'
import { it, vi, expect, afterAll } from 'vitest'

const folder = mkdtempSync( join( tmpdir(), 'alchemy-' ))
const file   = join( folder, 'alchemy.sqlite' )

vi.mock( '#alchemy/collections', () => ({ collections: [{ name: 'home' }] }))
vi.mock( '#imports', () => ({ useRuntimeConfig: () => ({ alchemy: { database: file } }) }))

afterAll(() => rmSync( folder, { recursive: true }))

it( 'keeps drafts written before values had types', async () => {
  const old = new DatabaseSync( file )
  old.exec( `
    CREATE TABLE drafts ( collection TEXT, document TEXT, field TEXT, value TEXT, base TEXT, editor_name TEXT, editor_email TEXT, updated_at INTEGER, PRIMARY KEY ( collection, document, field ));
    CREATE TABLE published ( collection TEXT, document TEXT, field TEXT, value TEXT, superseded TEXT, PRIMARY KEY ( collection, document, field ));
    CREATE TABLE sessions ( token_hash TEXT PRIMARY KEY, email TEXT, name TEXT, picture TEXT DEFAULT '', expires_at INTEGER );
    CREATE TABLE accounts ( email TEXT PRIMARY KEY, google_id TEXT );
    INSERT INTO sessions VALUES ( 'a', 'ana@example.com', 'Ana', 'old.png', 1 ), ( 'b', 'ana@example.com', 'Ana', 'new.png', 2 );
    INSERT INTO accounts VALUES ( 'ana@example.com', '1' ), ( 'boris@example.com', '2' );
    INSERT INTO published VALUES ( 'home', 'home/home.yml', 'hero.lead', '"New"', '["Old"]' );
    INSERT INTO drafts VALUES ( 'home', 'home/home.yml', 'hero.title', 'Say "12"', 'Old', 'Ana', 'ana@example.com', 1 );
    INSERT INTO drafts VALUES ( 'renamed', 'renamed/old.yml', 'title', 'Old', 'Older', 'Ana', 'ana@example.com', 2 );
  ` )
  old.close()
  const { getDatabase } = await import( '../../src/runtime/server/utils/database' )
  const { getDrafts }   = await import( '../../src/runtime/server/utils/drafts' )
  expect( getDrafts()).toMatchObject([{ value: 'Say "12"' }])
  // One of a file that the project no longer has doesn't get in the way, but isn't thrown away either
  expect( getDatabase().prepare( 'SELECT collection FROM drafts' ).all()).toHaveLength( 2 )
  // Values published before commits were noted stay, without one
  expect( getDatabase().prepare( 'SELECT value, version FROM published' ).all()).toMatchObject([{ value: '"New"', version: '' }])
  // Pictures used to be known only while someone was signed in
  expect( getDatabase().prepare( 'SELECT picture FROM accounts ORDER BY email' ).all()).toMatchObject([{ picture: 'new.png' }, { picture: '' }])
  // Google used to be the only way to sign in
  expect( getDatabase().prepare( 'SELECT google_id, github_id FROM accounts ORDER BY email' ).all()).toMatchObject([{ google_id: '1', github_id: '' }, { google_id: '2', github_id: '' }])
  getDatabase().close()
  // Opening it again must not convert the values a second time
  vi.resetModules()
  const again = await import( '../../src/runtime/server/utils/drafts' )
  expect( again.getDrafts()).toMatchObject([{ value: 'Say "12"' }])
})
