import { randomBytes } from 'node:crypto'

import type { Filter, Store, StoredAccount, StoredConnection, StoredDraft, StoredPreview, StoredPublication, StoredUpload, StoredValue } from './store'

type Table = 'drafts' | 'uploads' | 'accounts' | 'previews' | 'published' | 'connections' | 'publications'

/** One thing in the store, as it is kept. */

export interface StoredRecord {
  /** When it was stored. Later than anything that was there before. */
  at:    number
  /** As JSON. */
  value: string
}

/** One thing that changed since, but isn't stored yet. */

export interface RecordChange {
  /** Tells whether it was stored already, when the answer got lost. */
  id:      string
  /** When the version it replaces was stored. 0 when there was none. */
  seen:    number
  /** Ids it had before. One of them may be stored, when the answer got lost. */
  earlier: string[]
  /** Missing when it was removed. */
  value?:  string
}

export interface PendingFile {
  name: string
  data: Uint8Array
}

/** What one request works with. */

export interface Records {
  files:     Map<string, PendingFile>
  stored:    ReadonlyMap<string, StoredRecord>
  changes:   Map<string, RecordChange>
  isChanged: boolean
}

const MAX_EARLIER = 20

export type RecordStore = Pick<Store, Table | 'versions' | 'runTogether'>

/** An upload that also knows where its content is. */

export type FiledUpload = StoredUpload & { blob?: string }

export function getRecordKey( table: Table, ...names: string[] ) {

  return JSON.stringify([ table, ...names ])

}

/** @returns the table and names it was made of */

export function readRecordKey( key: string ) {

  return JSON.parse( key ) as [ Table, ...string[] ]

}

/**
 * A store in memory, for places that can't be asked in the middle of something. It starts from what was stored when the
 * request began, and notes every change. Nothing is kept until those are saved.
 */

export function createRecordStore( records: Records, readFile: ( upload: FiledUpload ) => Promise<Uint8Array | undefined> ): RecordStore {

  function find<T>( key: string ) {

    const change = records.changes.get( key )
    const value  = change ? change.value : records.stored.get( key )?.value

    // Read again each time, as others change what they get

    return value === undefined ? undefined : JSON.parse( value ) as T

  }

  function list<T>( table: Table, containing?: string ) {

    const start = JSON.stringify([ table ]).slice( 0, -1 )
    const keys  = new Set([ ...records.stored.keys(), ...records.changes.keys() ])

    return [ ...keys ].filter( key => key.startsWith( `${start},` )).flatMap( key => {
      const item = find<T>( key )

      if ( !item || !containing )
        return item ? [ item ] : []

      const { kept, value } = item as Partial<StoredDraft>

      return JSON.stringify([ value, kept ]).includes( containing ) ? [ item ] : []

    })

  }

  function write( key: string, value?: object ) {

    const before = records.changes.get( key )
    const seen   = before?.seen ?? records.stored.get( key )?.at ?? 0

    records.isChanged = true

    // Something nobody ever kept leaves nothing behind. An earlier version may be stored without anyone knowing.

    if ( !value && !seen && !before )
      records.changes.delete( key )
    else
      records.changes.set( key, {
        id:      randomBytes( 6 ).toString( 'base64url' ),
        seen,
        value:   value && JSON.stringify( value ),
        earlier: before ? [ ...before.earlier, before.id ].slice( -MAX_EARLIER ) : []
      })

  }

  /** Lists drafts or published values. */

  function select<T extends StoredDraft | StoredValue>( table: 'drafts' | 'published', { id, field, collection, containing }: Filter = {}) {

    return list<T>( table, containing ).filter( item =>
      ( id === undefined || item.id === id ) && ( field === undefined || item.field === field ) && ( collection === undefined || item.collection === collection )
    )

  }

  const getFieldKey = ( table: 'drafts' | 'published', { id, field, collection }: StoredDraft | StoredValue | Parameters<Store['drafts']['find']>[0] ) =>
    getRecordKey( table, collection, id, field )

  const removeUpload = ( name: string ) => {
    records.files.delete( name )
    write( getRecordKey( 'uploads', name ))
  }

  const removeConnection = ({ id, editorEmail }: Pick<StoredConnection, 'id' | 'editorEmail'> ) => write( getRecordKey( 'connections', editorEmail, id ))

  return {

    runTogether( work ) {

      const { files, changes, isChanged } = records

      records.files   = new Map( files )
      records.changes = new Map( changes )

      try {

        return work()

      }
      catch ( error ) {

        Object.assign( records, { files, changes, isChanged })
        throw error

      }

    },

    drafts: {

      list: filter => select<StoredDraft>( 'drafts', filter ).sort(( a, b ) => b.updatedAt - a.updatedAt ),

      find: draft => find<StoredDraft>( getFieldKey( 'drafts', draft )),

      add( draft ) {

        if ( find( getFieldKey( 'drafts', draft )))
          return false

        write( getFieldKey( 'drafts', draft ), draft )
        return true

      },

      save: draft => write( getFieldKey( 'drafts', draft ), draft ),

      remove({ updatedAt, ...draft }) {

        const removed = select<StoredDraft>( 'drafts', draft ).filter( item => updatedAt === undefined || item.updatedAt === updatedAt )

        removed.forEach( item => write( getFieldKey( 'drafts', item )))

        return removed.length

      },

      move( from, id ) {

        for ( const draft of select<StoredDraft>( 'drafts', { id: from.id, collection: from.collection }) ) {
          write( getFieldKey( 'drafts', draft ))
          write( getFieldKey( 'drafts', { ...draft, id }), { ...draft, id })
        }

      }

    },

    published: {

      list: filter => select<StoredValue>( 'published', filter ),

      add: value => write( getFieldKey( 'published', value ), value ),

      remove({ value, ...place }) {

        select<StoredValue>( 'published', place )
          .filter( item => value === undefined || JSON.stringify( item.value ) === JSON.stringify( value ))
          .forEach( item => write( getFieldKey( 'published', item )))

      }

    },

    uploads: {

      list: () => list<StoredUpload>( 'uploads' ).sort(( a, b ) => b.createdAt - a.createdAt || a.name.localeCompare( b.name )),

      find: name => find<StoredUpload>( getRecordKey( 'uploads', name )),

      async read( name ) {

        const upload = find<FiledUpload>( getRecordKey( 'uploads', name ))

        return records.files.get( name )?.data ?? ( upload && await readFile( upload ))

      },

      add({ name, data }) {

        const known = find<FiledUpload>( getRecordKey( 'uploads', name ))

        write( getRecordKey( 'uploads', name ), { ...known ?? { name, version: '' }, createdAt: Date.now() })

        if ( !known )
          records.files.set( name, { name, data })

      },

      publish( name, version ) {

        const upload = find<FiledUpload>( getRecordKey( 'uploads', name ))

        if ( upload )
          write( getRecordKey( 'uploads', name ), { ...upload, version })

      },

      remove: removeUpload

    },

    publications: {

      find: version => find<StoredPublication>( getRecordKey( 'publications', version )),

      // The first one counts. Any other is the same again, after its answer got lost.

      add( publication ) {

        const key = getRecordKey( 'publications', publication.version )

        if ( !find( key ))
          write( key, publication )

      }

    },

    versions: {

      list: () => [ ...new Set([ ...list<StoredValue>( 'published' ), ...list<StoredUpload>( 'uploads' ) ].map( item => item.version ).filter( Boolean )) ],

      forget( version ) {

        list<StoredValue>( 'published' ).filter( item => item.version === version ).forEach( item => write( getFieldKey( 'published', item )))
        list<StoredUpload>( 'uploads' ).filter( item => item.version === version ).forEach( item => removeUpload( item.name ))

      }

    },

    accounts: {

      list: () => list<StoredAccount>( 'accounts' ),

      find: email => find<StoredAccount>( getRecordKey( 'accounts', email )),

      // Signing in again usually changes nothing

      save( account ) {

        const key = getRecordKey( 'accounts', account.email )

        if ( JSON.stringify( find( key )) !== JSON.stringify( account ))
          write( key, account )

      }

    },

    previews: {

      find: key => list<StoredPreview>( 'previews' ).find( preview => preview.key === key ),

      findOf: email => find<StoredPreview>( getRecordKey( 'previews', email )),

      add: preview => write( getRecordKey( 'previews', preview.editorEmail ), preview ),

      removeOf: email => write( getRecordKey( 'previews', email )),

      removeExpired() {

        list<StoredPreview>( 'previews' ).filter( preview => preview.expiresAt < Date.now()).forEach( preview => write( getRecordKey( 'previews', preview.editorEmail )))

      }

    },

    connections: {

      find: id => list<StoredConnection>( 'connections' ).find( connection => connection.id === id ),

      list: email => list<StoredConnection>( 'connections' ).filter( connection => connection.editorEmail === email ),

      save: connection => write( getRecordKey( 'connections', connection.editorEmail, connection.id ), connection ),

      remove: removeConnection,

      removeExpired() {

        list<StoredConnection>( 'connections' ).filter( connection => connection.expiresAt < Date.now()).forEach( removeConnection )

      }

    }

  }

}
