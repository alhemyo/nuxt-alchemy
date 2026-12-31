import { createServer } from 'node:http'
import { createHash, createVerify, generateKeyPairSync } from 'node:crypto'

import type { AddressInfo } from 'node:net'

/** One request the site made, without its body. */

export interface Call { method: string, path: string }

const hash = ( value: unknown ) => createHash( 'sha1' ).update( JSON.stringify( value )).digest( 'hex' )

/**
 * A stand-in for GitHub on this computer, following its documented REST API. It keeps files in memory,
 * checks the app's signature, and refuses what GitHub would refuse.
 */

export async function startGitHub( files: Record<string, string> ) {
  const { publicKey, privateKey } = generateKeyPairSync( 'rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs1', format: 'pem' } })
  const trees   = new Map<string, Record<string, string>>()
  const commits = new Map<string, { tree: string, message: string, parents: string[] }>()
  const blobs   = new Map<string, string>()
  const refs    = new Map<string, string>()
  const calls: Call[] = []
  const tokens  = new Set<string>()
  let head      = ''
  let failure: (( call: Call ) => { status: number, headers?: Record<string, string>, isApplied?: boolean } | undefined ) | undefined
  let beforeMove: (() => void ) | undefined
  let isInstalled = true
  let isProtected = false
  let delay       = 0
  let permissions: Record<string, string> = { contents: 'write', email_addresses: 'read' }
  const codes = new Set([ 'one-time-code' ])

  const addTree   = ( content: Record<string, string> ) => { const sha = hash( content ); trees.set( sha, content ); return sha }
  const addCommit = ( tree: string, message: string, parents: string[] ) => { const sha = hash([ tree, message, parents ]); commits.set( sha, { tree, message, parents }); return sha }
  const getFiles  = ( commit = head ) => trees.get( commits.get( commit )!.tree )!
  const push      = ( changes: Record<string, string> ) => { head = addCommit( addTree({ ...getFiles(), ...changes }), 'Pushed by a developer', [ head ]) }

  // From the newest to the first. Unknown commits have none.
  const getHistory = ( sha: string ): string[] => commits.has( sha ) ? [ sha, ...commits.get( sha )!.parents.flatMap( getHistory ) ] : []

  // What GitHub tells about one commit. It has the email of the author too, which must not reach a browser.
  function describe( sha: string ) {
    const { message, parents } = commits.get( sha )!
    const [ after, before ]    = [ getFiles( sha ), parents[0] ? getFiles( parents[0] ) : {} ] as Record<string, string>[]
    const names = [ ...new Set([ ...Object.keys( before! ), ...Object.keys( after! ) ]) ].filter( name => before![name] !== after![name] )
    const author = { name: 'Dev Eloper', email: 'dev@example.com', date: '2026-12-01T09:30:00Z' }
    return {
      sha,
      files:   names.map( filename => ({ filename, status: filename in before! ? filename in after! ? 'modified' : 'removed' : 'added' })),
      commit:  { author, message, committer: author },
      parents: parents.map( parent => ({ sha: parent }))
    }
  }

  function isAppProof( token: string ) {
    const [ header, claims, signature ] = token.split( '.' )
    if ( !signature || !createVerify( 'RSA-SHA256' ).update( `${header}.${claims}` ).verify( publicKey, signature, 'base64url' ))
      return false
    const { iat, exp, iss } = JSON.parse( Buffer.from( claims!, 'base64url' ).toString())
    const now = Date.now() / 1000
    return iss === '12345' && iat <= now && exp > now && exp <= now + 600
  }

  function answer( method: string, url: URL, token: string, body: any ): [ number, unknown ] {
    const path = decodeURIComponent( url.pathname )
    if ( path === '/users/acme' )
      return [ 200, { type: 'Organization' } ]
    // The code of a new app works once
    if ( method === 'POST' && path.startsWith( '/app-manifests/' ))
      return codes.delete( path.split( '/' )[2]! ) ? [ 201, { id: 12345, pem: privateKey, html_url: 'https://github.example/apps/bakery-alchemy', client_id: 'known-id', client_secret: 'known-secret' } ] : [ 404, { message: 'Not Found' } ]
    // Checks a token that someone signed in with. This one doesn't exist.
    if ( method === 'POST' && path === '/applications/known-id/token' )
      return token === `Basic ${Buffer.from( 'known-id:known-secret' ).toString( 'base64' )}` ? [ 404, { message: 'Not Found' } ] : [ 401, { message: 'Bad credentials' } ]
    if ( path === '/app' )
      return isAppProof( token ) ? [ 200, { slug: 'bakery-alchemy', owner: { type: 'Organization', login: 'acme' }, html_url: 'https://github.example/apps/bakery-alchemy', permissions } ] : [ 401, {} ]
    if ( path === '/repos/acme/bakery/installation' && !isInstalled && isAppProof( token ))
      return [ 404, { message: 'Not Found' } ]
    if ( path === '/repos/acme/bakery/installation' )
      return isAppProof( token ) ? [ 200, { id: 7, permissions: { contents: 'write' }, repository_selection: 'selected' } ] : [ 401, { message: 'A JSON web token could not be decoded' } ]
    if ( path.endsWith( '/installation' ) && isAppProof( token ))
      return [ 404, { message: 'Not Found' } ]
    if ( method === 'POST' && path === '/app/installations/7/access_tokens' ) {
      if ( !isAppProof( token ))
        return [ 401, { message: 'A JSON web token could not be decoded' } ]
      if ( JSON.stringify( body ) !== JSON.stringify({ permissions: { contents: 'write' }, repositories: [ 'bakery' ] }))
        return [ 422, { message: 'Asks for more than it needs' } ]
      const created = `ghs_${tokens.size}secret`
      tokens.add( created )
      return [ 201, { token: created, expires_at: new Date( Date.now() + 3600_000 ).toISOString() } ]
    }
    if ( !tokens.has( token ))
      return [ 401, { message: 'Bad credentials' } ]
    const route = path.replace( '/repos/acme/bakery/', '' )
    if ( method === 'GET' && route === 'branches/main' )
      return [ 200, { name: 'main', commit: { sha: head, commit: { tree: { sha: commits.get( head )!.tree } } }, protected: isProtected } ]
    if ( method === 'GET' && route === 'git/ref/heads/main' )
      return [ 200, { ref: 'refs/heads/main', object: { type: 'commit', sha: head } } ]
    // A folder leaves out commits that didn't touch it
    if ( method === 'GET' && route === 'commits' ) {
      const [ page, count ] = [ 'page', 'per_page' ].map( name => Number( url.searchParams.get( name ))) as [ number, number ]
      const folder = url.searchParams.get( 'path' ) ?? ''
      const found  = getHistory( url.searchParams.get( 'sha' ) === 'main' ? head : '' ).filter( sha => describe( sha ).files.some( file => file.filename.startsWith( folder )))
      return [ 200, found.slice(( page - 1 ) * count, page * count ).map( sha => ({ ...describe( sha ), files: undefined })) ]
    }
    if ( method === 'GET' && route.startsWith( 'commits/' )) {
      const sha = route.slice( 'commits/'.length )
      return commits.has( sha ) ? [ 200, describe( sha ) ] : [ 422, { message: `No commit found for SHA: ${sha}` } ]
    }
    if ( method === 'GET' && route.startsWith( 'git/commits/' )) {
      const commit = commits.get( route.slice( 'git/commits/'.length ))
      return commit ? [ 200, { tree: { sha: commit.tree } } ] : [ 404, { message: 'Not Found' } ]
    }
    if ([ 'GET', 'HEAD' ].includes( method ) && route.startsWith( 'contents/' )) {
      const ref  = url.searchParams.get( 'ref' )!
      const file = getFiles( ref === 'main' ? head : ref )[route.slice( 'contents/'.length )]
      return file === undefined ? [ 404, { message: 'Not Found' } ] : [ 200, file ]
    }
    if ( method === 'GET' && route.startsWith( 'compare/' )) {
      const [ base, tip ] = route.slice( 'compare/'.length ).split( '...' ).map( name => name === 'main' ? head : name ) as [ string, string ]
      const shared = getHistory( tip ).find( sha => getHistory( base ).includes( sha ))
      return shared ? [ 200, { merge_base_commit: { sha: shared } } ] : [ 404, { message: 'Not Found' } ]
    }
    // Files that aren't text are kept as base64
    if ( method === 'POST' && route === 'git/blobs' ) {
      const sha = hash( body )
      blobs.set( sha, `${body.encoding}:${body.content}` )
      return [ 201, { sha } ]
    }
    if ( method === 'GET' && route.startsWith( 'git/blobs/' )) {
      const blob = blobs.get( route.slice( 'git/blobs/'.length ))
      return blob === undefined ? [ 404, { message: 'Not Found' } ] : [ 200, blob ]
    }
    if ( method === 'GET' && route.startsWith( 'git/matching-refs/' ))
      return [ 200, [ ...refs ].filter(([ name ]) => name.startsWith( `refs/${route.slice( 'git/matching-refs/'.length )}` )).map(([ ref, sha ]) => ({ ref, object: { type: 'commit', sha } })) ]
    if ( method === 'POST' && route === 'git/refs' ) {
      if ( refs.has( body.ref ))
        return [ 422, { message: 'Reference already exists' } ]
      refs.set( body.ref, body.sha )
      return [ 201, {} ]
    }
    if ( method === 'PATCH' && refs.has( `refs/${route.slice( 'git/refs/'.length )}` )) {
      const name = `refs/${route.slice( 'git/refs/'.length )}`
      if ( body.force || !commits.get( body.sha )?.parents.includes( refs.get( name )! ))
        return [ 422, { message: 'Reference cannot be updated' } ]
      refs.set( name, body.sha )
      return [ 200, {} ]
    }
    if ( method === 'POST' && route === 'git/trees' ) {
      const entries = body.tree as { sha?: string | null, path: string, content?: string }[]
      const before  = body.base_tree ? trees.get( body.base_tree )! : {}
      // A null leaves the file out, which must be there
      if ( entries.some( item => item.sha === null && !( item.path in before )))
        return [ 422, { message: 'GitRPC::BadObjectState' } ]
      const removed = entries.filter( item => item.sha === null ).map( item => item.path )
      if ( entries.some( item => item.sha && !blobs.has( item.sha )))
        return [ 422, { message: 'tree.sha is not a valid blob' } ]
      return [ 201, { sha: addTree( Object.fromEntries([ ...Object.entries( before ), ...entries.map( item => [ item.path, item.sha ? blobs.get( item.sha )! : item.content! ] as const ) ].filter(([ path ]) => !removed.includes( path )))) } ]
    }
    if ( method === 'POST' && route === 'git/commits' )
      return [ 201, { sha: addCommit( body.tree, body.message, body.parents ) } ]
    if ( method === 'PATCH' && route === 'git/refs/heads/main' ) {
      beforeMove?.()
      beforeMove = undefined
      if ( body.force || !commits.get( body.sha )?.parents.includes( head ))
        return [ 422, { message: 'Update is not a fast forward' } ]
      head = body.sha
      return [ 200, { object: { sha: head } } ]
    }
    return [ 404, { message: 'Not Found' } ]
  }

  head = addCommit( addTree( files ), 'First', [])

  const server = createServer( async ( request, response ) => {
    const chunks = []
    for await ( const chunk of request )
      chunks.push( chunk )
    const url    = new URL( request.url!, 'http://localhost' )
    const call   = { method: request.method!, path: url.pathname }
    const token  = request.headers.authorization?.replace( 'Bearer ', '' ) ?? ''
    const text   = Buffer.concat( chunks ).toString()
    const failed = failure?.( call )
    calls.push( call )
    if ( delay )
      await new Promise( done => setTimeout( done, delay ))
    const [ status, result ] = !request.headers[ 'user-agent' ] ? [ 403, {} ] : failed && !failed.isApplied ? [ failed.status, { message: 'Broken on purpose' } ] : answer( call.method, url, token, text ? JSON.parse( text ) : undefined )
    if ( failed?.isApplied )
      return response.destroy()
    // Asking whether something is new costs nothing
    const etag = `"${hash( result )}"`
    if ( status === 200 && request.headers[ 'if-none-match' ] === etag )
      return response.writeHead( 304 ).end()
    response.writeHead( status, { etag, ...failed?.headers })
    response.end( call.method === 'HEAD' ? undefined : typeof result === 'string' ? result.startsWith( 'base64:' ) ? Buffer.from( result.slice( 7 ), 'base64' ) : result : JSON.stringify( result ))
  })

  await new Promise<void>( done => server.listen( 0, '127.0.0.1', done ))

  return {
    push,
    refs,
    calls,
    readRef:      ( name: string ) => getFiles( refs.get( name )),
    getFiles,
    settings: {
      NUXT_ALCHEMY_GITHUB_APP_ID:      '12345',
      NUXT_ALCHEMY_GITHUB_API_URL:     `http://127.0.0.1:${( server.address() as AddressInfo ).port}`,
      NUXT_ALCHEMY_GITHUB_REPOSITORY:  'acme/bakery',
      NUXT_ALCHEMY_GITHUB_PRIVATE_KEY: privateKey.replaceAll( '\n', '\\n' )
    },
    getHead:      () => ({ sha: head, ...commits.get( head )! }),
    failWhen:     ( check?: typeof failure ) => { failure = check },
    // Makes every request take as long, in milliseconds
    setDelay:     ( value: number ) => { delay = value },
    revokeTokens: () => tokens.clear(),
    setInstalled: ( value: boolean ) => { isInstalled = value },
    setPermissions: ( value: Record<string, string> ) => { permissions = value },
    setProtected: ( value: boolean ) => { isProtected = value },
    // Someone pushes while a publication is on its way
    pushDuring:   ( changes: Record<string, string> ) => { beforeMove = () => push( changes ) },
    stop:         () => new Promise( done => { server.closeAllConnections(); server.close( done ) })
  }
}
