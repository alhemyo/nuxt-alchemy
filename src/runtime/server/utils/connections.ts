import { mayEdit } from './session'
import { getStore } from './store'
import { getHeader } from 'h3'
import { createHash, randomBytes } from 'node:crypto'
import { getScope, getAssistantAddresses } from './assistants'

import type { Editor } from './session'
import type { H3Event } from 'h3'
import type { AssistantClient } from './assistant-client'
import type { StoredConnection } from './store'

const SECOND = 1000
const DAY    = 24 * 60 * 60 * SECOND

/** Long enough for the assistant's server to come back with it. */

const CODE_LIFETIME = 120 * SECOND

const TOKEN_LIFETIME = 60 * 60 * SECOND

/** A connection that nobody uses ends by itself. */

const CONNECTION_LIFETIME = 90 * DAY

/** An assistant that didn't get the answer may ask again with the same token. */

const GRACE = 60 * SECOND

/** Changes of others are at most this old, so a connection also ends at once on another server. */

const MAX_AGE = 3 * SECOND

const MAX_CONNECTIONS = 10

/** How long to wait before looking again for a token that isn't known. A flood of guesses asks GitHub no more often. */

const PAUSE = 1 * SECOND

/** What a token looks like: its connection, and a secret. One for renewing has a second part. */

const TOKEN = /^[\w-]{16}\.[\w-]{43}(?:[\w-]{43})?$/

const SECRET_LENGTH = 43

/** What the assistant sends to get its first tokens. */

export interface CodeRequest {
  code:        string
  clientId:    string
  verifier:    string
  resource?:   string
  redirectUri: string
}

export interface RenewRequest {
  token:     string
  clientId:  string
  resource?: string
}

// ---- [ TOKENS ]

/** The store only knows a fingerprint, so nobody can connect with what is in there. */

function createHashOf( token: string ) {

  return createHash( 'sha256' ).update( token ).digest( 'base64url' )

}

function createSecret() {

  return randomBytes( 32 ).toString( 'base64url' )

}

/**
 * A token starts with the connection it belongs to.
 *
 * @param family What all tokens for renewing the same connection have in common
 */

function createToken( id: string, family = '' ) {

  return `${id}.${family}${createSecret()}`

}

function findByToken( token: string ) {

  const connection = getStore().connections.find( token.split( '.' )[0]! )

  return connection && connection.expiresAt > Date.now() ? connection : undefined

}

/** @returns the part of a token for renewing that stays the same, or an empty text */

function getFamily( token: string ) {

  const secret = token.split( '.' )[1] ?? ''

  return secret.length > SECRET_LENGTH ? secret.slice( 0, SECRET_LENGTH ) : ''

}

/** Tells whether a token was once made here, also when it is of no use any more. */

function isKnown( token: string ) {

  const connection = findByToken( token )

  if ( !connection )
    return false

  const { code, family, earlier, renewal, tokens } = connection

  return [ code?.hash, renewal, earlier?.hash, ...tokens.map( item => item.hash ) ].includes( createHashOf( token )) || Boolean( family && family === createHashOf( getFamily( token )))

}

/**
 * Looks for a token without asking GitHub each time, as anyone can send one.
 *
 * One that isn't known can be from another server, a moment ago. After the pause, whatever was looked up during it is
 * new enough, so many of them share one look.
 */

async function recognize( token: string ) {

  if ( !TOKEN.test( token ))
    return false

  const store = getStore()

  await store.refresh( MAX_AGE )

  if ( isKnown( token ))
    return true

  await new Promise( done => setTimeout( done, PAUSE ))
  await store.refresh( PAUSE )

  return isKnown( token )

}

// ---- [ CONNECTING ]

interface ConnectionOptions {
  resource:    string
  /** Whether it may make drafts. */
  canChange:   boolean
  challenge:   string
  redirectUri: string
}

/**
 * Notes that an editor allowed an assistant to connect.
 *
 * @param challenge The assistant proves with the secret behind it that it is the one who asked
 * @returns a code that the assistant exchanges for its tokens, once
 */

export async function startConnection( editor: Editor, client: AssistantClient, { resource, canChange, challenge, redirectUri }: ConnectionOptions ) {

  const store = getStore()
  const now   = Date.now()
  const id    = randomBytes( 12 ).toString( 'base64url' )
  const code  = createToken( id )

  store.runTogether(() => {

    const { list, save, remove, removeExpired } = store.connections

    removeExpired()

    // The one that wasn't used for the longest time makes room

    list( editor.email )
      .sort(( a, b ) => b.usedAt - a.usedAt )
      .slice( MAX_CONNECTIONS - 1 )
      .forEach( remove )

    save({
      id,
      resource,
      canChange,
      name:        client.name,
      clientId:    client.id,
      usedAt:      now,
      expiresAt:   now + CODE_LIFETIME,
      editorName:  editor.name,
      editorEmail: editor.email,
      code:        { hash: createHashOf( code ), challenge, redirectUri },
      tokens:      []
    })

  })

  await store.save({ email: editor.email })

  return code

}

/** @returns undefined when the code isn't right, or not for this assistant */

export async function exchangeCode( event: H3Event, { code, clientId, resource, verifier, redirectUri }: CodeRequest ) {

  if ( !await recognize( code ))
    return undefined

  const store = getStore()

  await store.refresh()

  const answer = store.runTogether(() => {

    const connection = findByToken( code )

    if ( !connection?.code || !belongsTo( connection, clientId, resource ) || !mayEdit( connection.editorEmail, event ))
      return undefined

    const { hash, challenge, redirectUri: expected } = connection.code

    if ( hash !== createHashOf( code ) || challenge !== createHashOf( verifier ) || redirectUri !== expected )
      return undefined

    return issueTokens( connection, createSecret())

  })

  return keep( answer )

}

/** Gives an assistant new tokens for its last ones. Each works once. */

export async function renewTokens( event: H3Event, { token, clientId, resource }: RenewRequest ) {

  if ( !await recognize( token ))
    return undefined

  const store = getStore()

  await store.refresh()

  const answer = store.runTogether(() => {

    const connection = findByToken( token )

    if ( !connection || !belongsTo( connection, clientId, resource ) || !mayEdit( connection.editorEmail, event ))
      return undefined

    const hash   = createHashOf( token )
    const family = getFamily( token )

    if ( hash === connection.renewal )
      return issueTokens({ ...connection, earlier: { hash, until: Date.now() + GRACE } }, family )

    if ( hash === connection.earlier?.hash && connection.earlier.until > Date.now())
      return issueTokens( connection, family )

    if ( !family || createHashOf( family ) !== connection.family )
      return undefined

    // It was replaced long ago, so two have the same token, and one of them isn't the assistant

    store.connections.remove( connection )

    return { editorEmail: connection.editorEmail }

  })

  return keep( answer )

}

function belongsTo({ clientId, resource }: StoredConnection, client: string, address?: string ) {

  return clientId === client && ( address === undefined || address === resource )

}

function issueTokens({ code: _, ...connection }: StoredConnection, family: string ) {

  const now     = Date.now()
  const access  = createToken( connection.id )
  const renewal = createToken( connection.id, family )

  // The last one still works for requests that are on their way

  getStore().connections.save({
    ...connection,
    usedAt:    now,
    family:    createHashOf( family ),
    tokens:    [ { hash: createHashOf( access ), until: now + TOKEN_LIFETIME }, ...connection.tokens.slice( 0, 1 ) ],
    renewal:   createHashOf( renewal ),
    expiresAt: now + CONNECTION_LIFETIME
  })

  return {
    editorEmail: connection.editorEmail,
    tokens:      {
      scope:         getScope( connection ),
      token_type:    'Bearer',
      expires_in:    TOKEN_LIFETIME / SECOND,
      access_token:  access,
      refresh_token: renewal
    }
  }

}

/** Hands out tokens only after everyone else knows about them. */

async function keep( answer: Partial<ReturnType<typeof issueTokens>> | undefined ) {

  if ( answer )
    await getStore().save({ email: answer.editorEmail })

  return answer?.tokens

}

// ---- [ USING ]

/**
 * Finds the connection that a request comes from. Someone who may no longer edit has none.
 *
 * @returns undefined when it ended, or when the token is for something else
 */

export async function findConnection( event: H3Event ) {

  const [ , token ] = getHeader( event, 'authorization' )?.match( /^Bearer ([\w.-]+)$/i ) ?? []

  if ( !token || !await recognize( token ))
    return undefined

  const connection = findByToken( token )
  const hash       = createHashOf( token )

  if ( !connection?.tokens.some( item => item.hash === hash && item.until > Date.now()) || connection.resource !== getAssistantAddresses( event ).address )
    return undefined

  if ( mayEdit( connection.editorEmail, event ))
    return connection

  // Someone who may edit again one day starts without this assistant. One that never asked meanwhile is still there then.

  getStore().connections.remove( connection )
  await getStore().save({ email: connection.editorEmail })

  return undefined

}

// ---- [ MANAGING ]

/** Lists what an editor connected, the last used first. One that never came back for its tokens isn't connected. */

export function listConnections({ email }: Editor ) {

  return getStore().connections.list( email )
    .filter( item => !item.code && item.expiresAt > Date.now())
    .sort(( a, b ) => b.usedAt - a.usedAt )
    .map(({ id, name, usedAt, clientId, canChange }) => ({ id, name, usedAt, host: new URL( clientId ).hostname, canChange: Boolean( canChange ) }))

}

/** Ends a connection of an editor, and nobody else's. */

export async function endConnection({ email }: Editor, id: unknown ) {

  const store = getStore()
  const found = store.connections.list( email ).find( item => item.id === id )

  if ( found )
    store.connections.remove( found )

  await store.save({ email })

}

/** Ends the connection that a token belongs to, when an assistant was disconnected on its side. */

export async function endByToken( token: string, clientId: string ) {

  if ( !await recognize( token ))
    return

  const store = getStore()

  await store.refresh()

  const connection = findByToken( token )

  if ( !connection || connection.clientId !== clientId || !isKnown( token ))
    return

  store.connections.remove( connection )

  await store.save({ email: connection.editorEmail })

}
