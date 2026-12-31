import { getSettings } from './settings'
import { DatabaseSync } from 'node:sqlite'
import { chmodSync, mkdirSync } from 'node:fs'
import { dirname, resolve as resolvePath } from 'node:path'

const TABLES = `
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    email      TEXT NOT NULL,
    name       TEXT NOT NULL,
    picture    TEXT NOT NULL DEFAULT '',
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS previews (
    key          TEXT PRIMARY KEY,
    editor_email TEXT NOT NULL,
    expires_at   INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS connections (
    id           TEXT PRIMARY KEY,
    editor_email TEXT NOT NULL,
    expires_at   INTEGER NOT NULL,
    value        TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS accounts (
    email     TEXT PRIMARY KEY,
    google_id TEXT NOT NULL,
    github_id TEXT NOT NULL DEFAULT '',
    picture   TEXT NOT NULL DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS drafts (
    collection   TEXT NOT NULL,
    document     TEXT NOT NULL,
    field        TEXT NOT NULL,
    value        TEXT NOT NULL,
    base         TEXT NOT NULL,
    editor_name  TEXT NOT NULL,
    editor_email TEXT NOT NULL,
    updated_at   INTEGER NOT NULL,
    assistant    TEXT NOT NULL DEFAULT '',
    PRIMARY KEY ( collection, document, field )
  );

  CREATE TABLE IF NOT EXISTS published (
    collection TEXT NOT NULL,
    document   TEXT NOT NULL,
    field      TEXT NOT NULL,
    value      TEXT NOT NULL,
    version    TEXT NOT NULL DEFAULT '',
    superseded TEXT NOT NULL,
    PRIMARY KEY ( collection, document, field )
  );

  CREATE TABLE IF NOT EXISTS images (
    name         TEXT PRIMARY KEY,
    data         BLOB NOT NULL,
    version      TEXT NOT NULL,
    editor_name  TEXT NOT NULL,
    editor_email TEXT NOT NULL,
    created_at   INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS publications (
    id           INTEGER PRIMARY KEY,
    version      TEXT NOT NULL,
    changes      TEXT NOT NULL,
    editor_name  TEXT NOT NULL,
    editor_email TEXT NOT NULL,
    published_at INTEGER NOT NULL
  );
`

/** Raise this, and extend `updateTables`, whenever stored data changes its form. */

const VERSION = 6

let database: DatabaseSync | undefined

/** Opens Alchemy's own database on first use. Nuxt Content's is public, so drafts never go there. */

export function getDatabase() {

  if ( database )
    return database

  const file = resolvePath( getSettings().database )

  mkdirSync( dirname( file ), { recursive: true })

  const opened = new DatabaseSync( file )

  // Drafts and sessions are private, also from other users of the same server

  chmodSync( file, 0o600 )

  // Waiting briefly lets several server processes share the file

  opened.exec( 'PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;' )
  updateTables( opened )

  database = opened

  return opened

}

/** Creates missing tables, and converts data written by an older version. */

function updateTables( database: DatabaseSync ) {

  runTransaction( current => {

    current.exec( TABLES )

    const { user_version: version } = current.prepare( 'PRAGMA user_version' ).get() as { user_version: number }

    // Drafts used to be text only. As JSON, numbers and switches keep their type.

    if ( version < 1 )
      current.exec( 'UPDATE drafts SET value = json_quote( value ), base = json_quote( base )' )

    // Published values didn't say which commit they came from

    if ( version < 2 && !hasColumn( current, 'published', 'version' ))
      current.exec( 'ALTER TABLE published ADD COLUMN version TEXT NOT NULL DEFAULT \'\'' )

    // Sessions had no picture of the editor

    if ( version < 3 && !hasColumn( current, 'sessions', 'picture' ))
      current.exec( 'ALTER TABLE sessions ADD COLUMN picture TEXT NOT NULL DEFAULT \'\'' )

    // Pictures went away with the session, but the list of drafts needs those of everyone

    if ( version < 4 && !hasColumn( current, 'accounts', 'picture' )) {
      current.exec( 'ALTER TABLE accounts ADD COLUMN picture TEXT NOT NULL DEFAULT \'\'' )
      current.exec( 'UPDATE accounts SET picture = coalesce(( SELECT picture FROM sessions WHERE sessions.email = accounts.email ORDER BY expires_at DESC LIMIT 1 ), \'\' )' )
    }

    // Google was the only way to sign in

    if ( version < 5 && !hasColumn( current, 'accounts', 'github_id' ))
      current.exec( 'ALTER TABLE accounts ADD COLUMN github_id TEXT NOT NULL DEFAULT \'\'' )

    // Only people made drafts

    if ( version < 6 && !hasColumn( current, 'drafts', 'assistant' ))
      current.exec( 'ALTER TABLE drafts ADD COLUMN assistant TEXT NOT NULL DEFAULT \'\'' )

    current.exec( `PRAGMA user_version = ${VERSION}` )

  }, database )

}

function hasColumn( database: DatabaseSync, table: string, name: string ) {

  return database.prepare( 'SELECT 1 FROM pragma_table_info( ? ) WHERE name = ?' ).get( table, name ) !== undefined

}

/** Runs several statements as one, so nothing can change between a check and a write. */

export function runTransaction<T>( work: ( database: DatabaseSync ) => T, current = getDatabase()) {

  current.exec( 'BEGIN IMMEDIATE' )

  try {

    const result = work( current )
    current.exec( 'COMMIT' )

    return result

  }
  catch ( error ) {

    current.exec( 'ROLLBACK' )
    throw error

  }

}
