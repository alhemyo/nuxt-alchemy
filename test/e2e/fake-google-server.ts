import { createServer } from 'node:http'

/** Answers like Google when it is asked about a client. Only one is known. */
export async function startGoogle() {
  const server = createServer( async ( request, response ) => {
    let body = ''
    for await ( const chunk of request ) body += chunk
    const values  = new URLSearchParams( body )
    const isKnown = values.get( 'client_id' ) === 'known-id' && values.get( 'client_secret' ) === 'known-secret'
    response.writeHead( isKnown ? 400 : 401, { 'content-type': 'application/json' }).end( JSON.stringify({ error: isKnown ? 'invalid_grant' : 'invalid_client' }))
  })
  await new Promise<void>( done => server.listen( 0, '127.0.0.1', done ))
  return { url: `http://127.0.0.1:${( server.address() as { port: number }).port}`, stop: () => new Promise( done => server.close( done )) }
}
