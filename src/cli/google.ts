import { Problem } from './problem'

import type { Client } from './settings'

/**
 * Asks Google whether it knows the client, with a sign-in that can't succeed.
 *
 * @param api Where Google is. Tests use a stand-in.
 */

export async function isKnownClient( api: string, { clientId, clientSecret }: Client ) {

  const body = new URLSearchParams({ code: 'check', client_id: clientId, grant_type: 'authorization_code', redirect_uri: 'http://localhost', client_secret: clientSecret })

  try {

    const response = await fetch( `${api}/token`, { body, method: 'POST', redirect: 'error', signal: AbortSignal.timeout( 15_000 ) })

    const { error } = await response.json() as { error?: string }

    // Any other refusal is about the sign-in, and comes only once the client is accepted

    return error !== 'invalid_client' && error !== 'unauthorized_client'

  }
  catch {

    throw new Problem( 'Google can\'t be reached. Check your connection and run the command again.' )

  }

}
