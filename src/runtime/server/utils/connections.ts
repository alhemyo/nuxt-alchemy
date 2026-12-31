import { mayEdit } from './session'
import { getStore } from './store'
import { getHeader } from 'h3'
import { createHash, randomBytes } from 'node:crypto'
import { SCOPE, getAssistantAddresses } from './assistants'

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

/** A token starts with the connection it belongs to. */

function createToken( id: string ) {

  return `${id}.${randomBytes( 32 ).toString( 'base64url' )}`

}

function findByToken( token: string ) {

  const connection = getStore().connections.find( token.split( '.' )[0]! )

  return connection && connection.expiresAt > Date.now() ? connection : undefined

}

// ---- [ CONNECTING ]

/**
 * Notes that an editor allowed an assistant to connect.
 *
 * @param challenge The assistant proves with the secret behind it that it is the one who asked
 * @returns a code that the assistant exchanges for its tokens, once
 */

export async function startConnection( editor: Editor, client: AssistantClient, { resource, challenge, redirectUri }: { resource: string, challenge: string, redirectUri: string }) {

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

  const store = getStore()

  await store.refresh()

  const answer = store.runTogether(() => {

    const connection = findByToken( code )

    if ( !connection?.code || !belongsTo( connection, clientId, resource ) || !mayEdit( connection.editorEmail, event ))
      return undefined

    const { hash, challenge, redirectUri: expected } = connection.code

    if ( hash !== createHashOf( code ) || challenge !== createHashOf( verifier ) || redirectUri !== expected )
      return undefined

    return issueTokens( connection )

  })

  return keep( answer )

}

/** Gives an assistant new tokens for its last ones. Each works once. */

export async function renewTokens( event: H3Event, { token, clientId, resource }: RenewRequest ) {

  const store = getStore()

  await store.refresh()

  const answer = store.runTogether(() => {

    const connection = findByToken( token )

    if ( !connection || !belongsTo( connection, clientId, resource ) || !mayEdit( connection.editorEmail, event ))
      return undefined

    const hash = createHashOf( token )

    if ( hash === connection.renewal )
      return issueTokens({ ...connection, earlier: { hash, until: Date.now() + GRACE } })

    if ( hash !== connection.earlier?.hash )
      return undefined

    if ( connection.earlier.until > Date.now())
      return issueTokens( connection )

    // Two have the same token, and one of them isn't the assistant

    store.connections.remove( connection )

    return { editorEmail: connection.editorEmail }

  })

  return keep( answer )

}

function belongsTo({ clientId, resource }: StoredConnection, client: string, address?: string ) {

  return clientId === client && ( address === undefined || address === resource )

}

function issueTokens({ code: _, ...connection }: StoredConnection ) {

  const now     = Date.now()
  const access  = createToken( connection.id )
  const renewal = createToken( connection.id )

  // The last one still works for requests that are on their way

  getStore().connections.save({
    ...connection,
    usedAt:    now,
    tokens:    [ { hash: createHashOf( access ), until: now + TOKEN_LIFETIME }, ...connection.tokens.slice( 0, 1 ) ],
    renewal:   createHashOf( renewal ),
    expiresAt: now + CONNECTION_LIFETIME
  })

  return {
    editorEmail: connection.editorEmail,
    tokens:      {
      scope:         SCOPE,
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

  if ( !token )
    return undefined

  await getStore().refresh( MAX_AGE )

  const connection = findByToken( token )
  const hash       = createHashOf( token )

  if ( !connection || connection.resource !== getAssistantAddresses( event ).address || !mayEdit( connection.editorEmail, event ))
    return undefined

  return connection.tokens.some( item => item.hash === hash && item.until > Date.now()) ? connection : undefined

}

// ---- [ MANAGING ]

/** Lists what an editor connected, the last used first. One that never came back for its tokens isn't connected. */

export function listConnections({ email }: Editor ) {

  return getStore().connections.list( email )
    .filter( item => !item.code && item.expiresAt > Date.now())
    .sort(( a, b ) => b.usedAt - a.usedAt )
    .map(({ id, name, usedAt, clientId }) => ({ id, name, usedAt, host: new URL( clientId ).hostname }))

}

/** Ends a connection of an editor, and nobody else's. */

export async function endConnection({ email }: Editor, id: unknown ) {

  const store = getStore()
  const found = store.connections.list( email ).find( item => item.id === id )

  if ( found )
    store.connections.remove( found )

  await store.save({ email })

}
