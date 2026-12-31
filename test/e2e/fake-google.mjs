import { createHash } from 'node:crypto'

// Loaded into the test server before the site. Answers the token requests of Google and GitHub with what a
// test packed into the login code, after checking the code verifier the way they do.

const realFetch = globalThis.fetch

/** GitHub's tokens that still work. Each stands for one person. */
const tokens = new Map()

const unpack = code => JSON.parse( Buffer.from( code, 'base64url' ).toString())

function isRightLogin( body, challenge ) {
  return createHash( 'sha256' ).update( body.get( 'code_verifier' )).digest( 'base64url' ) === challenge && body.get( 'client_secret' ) === 'test-secret'
}

function answerGitHub( url, { body, method, headers }) {
  const { pathname } = new URL( url )
  if ( pathname === '/login/oauth/access_token' ) {
    const { challenge, person } = unpack( body.get( 'code' ))
    if ( !isRightLogin( body, challenge ))
      return Response.json({ error: 'bad_verification_code' })
    const token = `ghu_${tokens.size}`
    tokens.set( token, person )
    return Response.json({ access_token: token })
  }
  if ( method === 'DELETE' && pathname === '/applications/test-client/token' ) {
    tokens.set( JSON.parse( body ).access_token, undefined )
    return new Response( null, { status: 204 })
  }
  const person = tokens.get( headers.authorization.replace( 'Bearer ', '' ))
  if ( !person || ( pathname === '/user/emails' && !person.emails ))
    return Response.json({ message: 'Resource not accessible by integration' }, { status: 403 })
  return Response.json( pathname === '/user/emails' ? person.emails : person.user )
}

/** An assistant, and one that lies about its address. */
const ASSISTANT = { client_id: 'https://assistant.example/client.json', client_name: 'Helper <b>', redirect_uris: [ 'https://assistant.example/callback', 'http://localhost/callback' ] }

globalThis.fetch = async ( url, options ) => {
  if ( String( url ) === ASSISTANT.client_id || String( url ) === 'https://liar.example/client.json' )
    return Response.json( ASSISTANT )
  if ( /^https:\/\/(api\.)?github\.com\/(login|user|applications)/.test( String( url )))
    return answerGitHub( url, options )
  if ( String( url ) !== 'https://oauth2.googleapis.com/token' )
    return realFetch( url, options )
  const { challenge, claims } = unpack( options.body.get( 'code' ))
  if ( !isRightLogin( options.body, challenge ))
    return Response.json({ error: 'invalid_grant' }, { status: 400 })
  return Response.json({ id_token: `x.${Buffer.from( JSON.stringify( claims )).toString( 'base64url' )}.x` })
}
