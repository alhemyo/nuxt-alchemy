import { sqliteStore } from './sqlite-store'

import type { DraftRef } from './draft-scope'
import type { DraftConflict } from './bundles'
import type { DocumentRef, PublishRequest } from '../../types'

/** A change that isn't published. A new page, or a deleted picture, is one too. */

export interface StoredDraft extends DraftRef {
  /** What visitors saw when the draft began. */
  base:        unknown
  value:       unknown
  updatedAt:   number
  editorName:  string
  /** Must not leave the server. */
  editorEmail: string
  /** The name of the assistant, when one of this editor made it. */
  assistant?:  string
  /** What someone wrote before an assistant changed it. It comes back when this is undone. */
  kept?:       KeptDraft
}

export type KeptDraft = Pick<StoredDraft, 'kept' | 'value' | 'updatedAt' | 'editorName' | 'editorEmail'>

/** Says whose draft it is, and what is under it. */

export type DraftMark = Pick<StoredDraft, 'kept' | 'assistant' | 'editorName' | 'editorEmail'>

/** A value that is published, but not yet part of the running build. */

export interface StoredValue extends DraftRef {
  value:      unknown
  /** The commit it was published with. */
  version:    string
  /** What this value replaced. A build with one of these is older than the publication. */
  superseded: unknown[]
}

/** A picture or another file, without what is in it. */

export interface StoredUpload {
  name:      string
  /** The commit that added it to the repository. Empty for a draft. */
  version:   string
  createdAt: number
}

export interface StoredSession {
  name:      string
  email:     string
  picture:   string
  expiresAt: number
}

export interface StoredAccount {
  email:     string
  picture:   string
  /** Empty for someone who only signed in with GitHub. */
  googleId:  string
  /** Missing for those who signed in before GitHub was possible. */
  githubId?: string
}

export interface StoredPreview {
  key:         string
  expiresAt:   number
  editorEmail: string
}

/** An assistant that an editor connected. Of codes and tokens, there are only fingerprints. */

export interface StoredConnection {
  id:          string
  /** What the assistant calls itself. */
  name:        string
  /** When it got its last tokens. That is once an hour while it is used. */
  usedAt:      number
  clientId:    string
  /** The address that its tokens are for. */
  resource:    string
  expiresAt:   number
  editorName:  string
  /** Must not leave the server. */
  editorEmail: string
  /** While the assistant didn't get its first tokens yet. */
  code?:       { hash: string, challenge: string, redirectUri: string }
  /** The newest first. */
  tokens:      { hash: string, until: number }[]
  /** What it gets the next tokens with. */
  renewal?:    string
  /** Whether it may make drafts, and not only read. */
  canChange?:  boolean
  /** What it got the last ones with. */
  earlier?:    { hash: string, until: number }
  /** The part that all its renewals have in common, which tells an old one from a guess. */
  family?:     string
}

export interface StoredPublication {
  changes:     DraftRef[]
  version:     string
  editorName:  string
  editorEmail: string
  publishedAt: number
}

export interface SaveOptions {
  /** How old may be what is known about the changes of others, in milliseconds. By default, they are looked up. */
  maxAge?:  number
  /** Whose changes these are, when nobody is signed in yet. */
  email?:   string
  /** Which version to keep of drafts that someone else changed too. */
  choices?: Omit<PublishRequest, 'updatedAt'>[]
}

/** Narrows a list. What is left out doesn't matter. */

export type Filter = Partial<DraftRef> & {
  /** A text that is somewhere in the value, or in what is kept under it. */
  containing?: string
}

/**
 * Everything Alchemy has to remember between two requests. Nothing else may ask the database, so it can be kept
 * somewhere else too.
 *
 * All of it answers right away, except for reading the content of a file. A store that has to ask another server
 * loads what it needs before a request starts, and saves what changed before it ends.
 */

export interface Store {

  /**
   * Loads what others changed since the request started. Fails when that isn't possible.
   *
   * @param maxAge How old it may be, in milliseconds
   */
  refresh: ( maxAge?: number ) => Promise<void>

  /**
   * Keeps what changed right away, together with what still waits. Otherwise a store may do that later.
   *
   * @returns drafts that someone else changed at the same time, for which the editor has to choose
   */
  save: ( options?: SaveOptions ) => Promise<DraftConflict[]>

  /** Lets the browser remember something for a moment, where the server can't. It can't read or change it. */
  memory?: {
    write: ( value: unknown ) => string
    read:  ( key: string ) => unknown
  }

  /** Runs several steps as one: all of them count or none, and nobody else changes anything in between. */
  runTogether: <T>( work: () => T ) => T

  drafts: {
    /** The newest first. */
    list:   ( filter?: Filter ) => StoredDraft[]
    find:   ( draft: DraftRef ) => StoredDraft | undefined
    /** Adds a draft, and returns false when there is one already. */
    add:    ( draft: StoredDraft ) => boolean
    /** Adds a draft, or replaces the one that is there. */
    save:   ( draft: StoredDraft ) => void
    /** Removes all drafts of a document, or one. With a time, only while nobody changed it since. */
    remove: ( draft: DocumentRef & { field?: string, updatedAt?: number }) => number
    /** Gives the drafts of a document to another one in the same collection. */
    move:   ( from: DocumentRef, id: string ) => void
  }

  published: {
    list:   ( filter?: Filter ) => StoredValue[]
    add:    ( value: StoredValue ) => void
    /** Removes all values of a document, or one. With a value, only when it is still that one. */
    remove: ( value: DocumentRef & { field?: string, value?: unknown }) => void
  }

  uploads: {
    /** The newest first. */
    list:    () => StoredUpload[]
    find:    ( name: string ) => StoredUpload | undefined
    read:    ( name: string ) => Promise<Uint8Array | undefined>
    /** Keeps a file as a draft. The same one again counts as new. */
    add:     ( upload: { name: string, data: Uint8Array, editorName: string, editorEmail: string }) => void
    /** Notes the commit it was published with. */
    publish: ( name: string, version: string ) => void
    remove:  ( name: string ) => void
  }

  /** Who published what. The commit itself has only a name. */

  publications: {
    find: ( version: string ) => StoredPublication | undefined
    add:  ( publication: StoredPublication ) => void
  }

  /** Published values and files wait here until a build has them. */

  versions: {
    list:   () => string[]
    /** Drops everything that was published with a commit. */
    forget: ( version: string ) => void
  }

  /** By the token in the editor's cookie. */

  sessions: {
    /** Finds a session that hasn't ended. */
    find:   ( token: string ) => StoredSession | undefined
    /** @returns the token */
    start:  ( session: StoredSession ) => string
    /** Ends a session early, where that is possible. Its cookie is deleted either way. */
    remove: ( token: string ) => void
  }

  accounts: {
    list: () => StoredAccount[]
    find: ( email: string ) => StoredAccount | undefined
    save: ( account: StoredAccount ) => void
  }

  /** The link an editor shares to show the drafts. Everyone has one at most. */

  previews: {
    find:          ( key: string ) => StoredPreview | undefined
    findOf:        ( email: string ) => StoredPreview | undefined
    add:           ( preview: StoredPreview ) => void
    removeOf:      ( email: string ) => void
    removeExpired: () => void
  }

  /** The assistants that editors connected. */

  connections: {
    find:          ( id: string ) => StoredConnection | undefined
    list:          ( email: string ) => StoredConnection[]
    /** Adds a connection, or replaces the one that is there. */
    save:          ( connection: StoredConnection ) => void
    remove:        ( connection: Pick<StoredConnection, 'id' | 'editorEmail'> ) => void
    removeExpired: () => void
  }

}

let findStore = (): Store => sqliteStore

/** Finds where Alchemy keeps everything: in its own database, unless the project chose another place. */

export function getStore() {

  return findStore()

}

/** Chooses another place. It is asked for the store of each request. */

export function useStore( find: () => Store ) {

  findStore = find

}
