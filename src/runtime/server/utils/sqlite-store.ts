import { createHash, randomBytes } from 'node:crypto'
import { getDatabase, runTransaction } from './database'

import type { Filter, Store, StoredDraft, StoredValue, StoredUpload, StoredAccount, StoredPreview, StoredSession, StoredConnection, StoredPublication } from './store'

/** A row with its values as they are stored: as JSON, so numbers and switches keep their type. */

type Row<T, K extends keyof T> = Omit<T, K> & Record<K, string>

const DRAFT       = 'SELECT collection, document AS id, field, value, base, editor_name AS editorName, editor_email AS editorEmail, updated_at AS updatedAt, assistant FROM drafts'
const VALUE       = 'SELECT collection, document AS id, field, value, version, superseded FROM published'
const UPLOAD      = 'SELECT name, version, created_at AS createdAt FROM images'
const ACCOUNT     = 'SELECT email, picture, google_id AS googleId, github_id AS githubId FROM accounts'
const PREVIEW     = 'SELECT key, expires_at AS expiresAt, editor_email AS editorEmail FROM previews'
const PUBLICATION = 'SELECT version, changes, editor_name AS editorName, editor_email AS editorEmail, published_at AS publishedAt FROM publications'

const ADD_DRAFT = 'INSERT INTO drafts ( collection, document, field, value, base, editor_name, editor_email, updated_at, assistant ) VALUES ( ?, ?, ?, ?, ?, ?, ?, ?, ? )'

/** Keeps everything in a file on the server. Nobody has to install or start anything for it. */

export const sqliteStore: Store = {

  // The database always has everything

  save:    async () => [],
  refresh: async () => {},

  // Within it, `getDatabase` is the same connection, so every step below takes part

  runTogether: work => runTransaction(() => work()),

  drafts: {

    list: filter => select<DraftRow>( DRAFT, filter, 'ORDER BY updated_at DESC' ).map( readDraft ),

    find: ({ id, field, collection }) => select<DraftRow>( DRAFT, { id, field, collection }).map( readDraft )[0],

    add: draft => run( `${ADD_DRAFT} ON CONFLICT DO NOTHING`, ...writeDraft( draft )) > 0,

    save( draft ) {

      run( `
        ${ADD_DRAFT} ON CONFLICT DO UPDATE SET
          base         = excluded.base,
          value        = excluded.value,
          assistant    = excluded.assistant,
          updated_at   = excluded.updated_at,
          editor_name  = excluded.editor_name,
          editor_email = excluded.editor_email
      `, ...writeDraft( draft ))

    },

    remove: ({ id, field, updatedAt, collection }) => remove( 'drafts', { id, field, updatedAt, collection }),

    move: ( from, id ) => void run( 'UPDATE drafts SET document = ? WHERE collection = ? AND document = ?', id, from.collection, from.id )

  },

  published: {

    list: filter => select<Row<StoredValue, 'value' | 'superseded'>>( VALUE, filter ).map( readValue ),

    add: ({ id, field, value, version, superseded, collection }) =>
      void run( 'INSERT INTO published ( collection, document, field, value, version, superseded ) VALUES ( ?, ?, ?, ?, ?, ? )', collection, id, field, JSON.stringify( value ), version, JSON.stringify( superseded )),

    remove: ({ id, field, value, collection }) => void remove( 'published', { id, field, value, collection })

  },

  uploads: {

    list: () => all<StoredUpload>( `${UPLOAD} ORDER BY created_at DESC, name` ),

    find: name => all<StoredUpload>( `${UPLOAD} WHERE name = ?`, name )[0],

    read: async name => all<{ data: Uint8Array }>( 'SELECT data FROM images WHERE name = ?', name )[0]?.data,

    add: ({ name, data, editorName, editorEmail }) =>
      void run( 'INSERT INTO images ( name, data, version, editor_name, editor_email, created_at ) VALUES ( ?, ?, \'\', ?, ?, ? ) ON CONFLICT DO UPDATE SET created_at = excluded.created_at', name, data, editorName, editorEmail, Date.now()),

    publish: ( name, version ) => void run( 'UPDATE images SET version = ? WHERE name = ?', version, name ),

    remove: name => void run( 'DELETE FROM images WHERE name = ?', name )

  },

  publications: {

    find( version ) {

      const [ row ] = all<Row<StoredPublication, 'changes'>>( `${PUBLICATION} WHERE version = ? ORDER BY id LIMIT 1`, version )

      return row && { ...row, changes: JSON.parse( row.changes ) as StoredPublication['changes'] }

    },

    add: ({ changes, version, editorName, editorEmail, publishedAt }) =>
      void run( 'INSERT INTO publications ( version, changes, editor_name, editor_email, published_at ) VALUES ( ?, ?, ?, ?, ? )', version, JSON.stringify( changes ), editorName, editorEmail, publishedAt )

  },

  versions: {

    list: () => all<{ version: string }>( 'SELECT version FROM published WHERE version <> \'\' UNION SELECT version FROM images WHERE version <> \'\'' ).map( row => row.version ),

    forget( version ) {

      run( 'DELETE FROM published WHERE version = ?', version )
      run( 'DELETE FROM images WHERE version = ?', version )

    }

  },

  sessions: {

    find: token => all<StoredSession>( 'SELECT name, email, picture, expires_at AS expiresAt FROM sessions WHERE token_hash = ? AND expires_at > ?', hashToken( token ), Date.now())[0],

    start({ name, email, picture, expiresAt }) {

      const token = randomBytes( 32 ).toString( 'base64url' )

      runTransaction(() => {
        run( 'DELETE FROM sessions WHERE expires_at < ?', Date.now())
        run( 'INSERT INTO sessions ( token_hash, email, name, picture, expires_at ) VALUES ( ?, ?, ?, ?, ? )', hashToken( token ), email, name, picture, expiresAt )
      })

      return token

    },

    remove: token => void run( 'DELETE FROM sessions WHERE token_hash = ?', hashToken( token ))

  },

  accounts: {

    list: () => all<StoredAccount>( ACCOUNT ),

    find: email => all<StoredAccount>( `${ACCOUNT} WHERE email = ?`, email )[0],

    save: ({ email, picture, googleId, githubId = '' }) =>
      void run( 'INSERT INTO accounts ( email, google_id, github_id, picture ) VALUES ( ?, ?, ?, ? ) ON CONFLICT DO UPDATE SET google_id = excluded.google_id, github_id = excluded.github_id, picture = excluded.picture', email, googleId, githubId, picture )

  },

  previews: {

    find: key => all<StoredPreview>( `${PREVIEW} WHERE key = ?`, key )[0],

    findOf: email => all<StoredPreview>( `${PREVIEW} WHERE editor_email = ?`, email )[0],

    add: ({ key, expiresAt, editorEmail }) =>
      void run( 'INSERT INTO previews ( key, editor_email, expires_at ) VALUES ( ?, ?, ? )', key, editorEmail, expiresAt ),

    removeOf: email => void run( 'DELETE FROM previews WHERE editor_email = ?', email ),

    removeExpired: () => void run( 'DELETE FROM previews WHERE expires_at < ?', Date.now())

  },

  connections: {

    find: id => all<{ value: string }>( 'SELECT value FROM connections WHERE id = ?', id ).map( readConnection )[0],

    list: email => all<{ value: string }>( 'SELECT value FROM connections WHERE editor_email = ?', email ).map( readConnection ),

    save: connection =>
      void run( 'INSERT INTO connections ( id, editor_email, expires_at, value ) VALUES ( ?, ?, ?, ? ) ON CONFLICT DO UPDATE SET expires_at = excluded.expires_at, value = excluded.value', connection.id, connection.editorEmail, connection.expiresAt, JSON.stringify( connection )),

    remove: ({ id }) => void run( 'DELETE FROM connections WHERE id = ?', id ),

    removeExpired: () => void run( 'DELETE FROM connections WHERE expires_at < ?', Date.now())

  }

}

/** Whoever reads the database must not be able to sign in with what is in it. */

function hashToken( token: string ) {

  return createHash( 'sha256' ).update( token ).digest( 'hex' )

}

// ---- [ ROWS ]

/** One column has the assistant and what is kept. It is empty when there is neither. */

type DraftRow = Row<StoredDraft, 'base' | 'value' | 'assistant'>

function readDraft({ assistant, ...row }: DraftRow ): StoredDraft {

  return { ...row, base: JSON.parse( row.base ), value: JSON.parse( row.value ), ...assistant && JSON.parse( assistant ) as Pick<StoredDraft, 'kept' | 'assistant'> }

}

function writeDraft({ kept, assistant, ...draft }: StoredDraft ) {

  return [ draft.collection, draft.id, draft.field, JSON.stringify( draft.value ), JSON.stringify( draft.base ), draft.editorName, draft.editorEmail, draft.updatedAt, kept || assistant ? JSON.stringify({ kept, assistant }) : '' ]

}

function readValue( row: Row<StoredValue, 'value' | 'superseded'> ): StoredValue {

  return { ...row, value: JSON.parse( row.value ), superseded: JSON.parse( row.superseded ) as unknown[] }

}

function readConnection({ value }: { value: string }) {

  return JSON.parse( value ) as StoredConnection

}

// ---- [ STATEMENTS ]

type Value = string | number | Uint8Array

function all<T>( statement: string, ...values: Value[] ) {

  return getDatabase().prepare( statement ).all( ...values ) as T[]

}

/** @returns how many rows changed */

function run( statement: string, ...values: Value[] ) {

  return Number( getDatabase().prepare( statement ).run( ...values ).changes )

}

function select<T>( statement: string, filter: Filter = {}, order = '' ) {

  const { sql, values } = createCondition( filter, statement === DRAFT )

  return all<T>( `${statement} ${sql} ${order}`, ...values )

}

function remove( table: 'drafts' | 'published', filter: Filter & { value?: unknown, updatedAt?: number }) {

  const { sql, values } = createCondition( filter )

  return run( `DELETE FROM ${table} ${sql}`, ...values )

}

function createCondition({ id, field, value, updatedAt, collection, containing }: Filter & { value?: unknown, updatedAt?: number }, isDraft = false ) {

  const conditions: [ string, Value | undefined ][] = [
    [ 'collection = ?', collection ],
    [ 'document = ?', id ],
    [ 'field = ?', field ],
    [ 'value = ?', value === undefined ? undefined : JSON.stringify( value ) ],
    [ 'updated_at = ?', updatedAt ],
    [ isDraft ? 'instr( value || assistant, ? ) > 0' : 'instr( value, ? ) > 0', containing ]
  ]

  const used = conditions.filter(( item ): item is [ string, Value ] => item[1] !== undefined )

  return {
    sql:    used.length ? `WHERE ${used.map(([ sql ]) => sql ).join( ' AND ' )}` : '',
    values: used.map(([ , value ]) => value )
  }

}
