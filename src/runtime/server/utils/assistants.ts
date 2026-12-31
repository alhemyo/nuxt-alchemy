import { createError } from 'h3'
import { getSettings, getSiteOrigin } from './settings'

import type { H3Event } from 'h3'

/** What an editor can allow an assistant. None of it is about publishing, which isn't possible at all. */

export const READING  = 'content:read'
export const DRAFTING = 'content:draft'

export const SCOPES = [ READING, DRAFTING ]

/** Some assistants ask for this to stay connected. They all do here, so it changes nothing. */

export const STAYING = 'offline_access'

/** @returns the scopes of a connection, in the form an assistant gets them */

export function getScope({ canChange }: { canChange?: boolean }) {

  return canChange ? SCOPES.join( ' ' ) : READING

}

/** Addresses that an assistant needs. */

export interface AssistantAddresses {
  /** Where an assistant says that it was disconnected on its side. */
  end:     string
  /** Where someone allows an assistant to connect. */
  allow:   string
  token:   string
  /** Names the site as the one who lets assistants in. */
  issuer:  string
  /** What an editor copies into their assistant. */
  address: string
}

/** Finds the addresses. Everything for assistants asks here first, so nothing works while the site doesn't want them. */

export function getAssistantAddresses( event: H3Event ): AssistantAddresses {

  const { loginPath, assistants } = getSettings( event )

  const origin = getSiteOrigin( event )

  if ( !assistants || !origin )
    throw createError({ statusCode: 404, message: 'This site doesn\'t connect to assistants.' })

  const issuer = `${origin}${loginPath}`

  return {
    issuer,
    end:     `${origin}/api/_alchemy/assistant-end`,
    allow:   `${issuer}/allow`,
    token:   `${origin}/api/_alchemy/assistant-token`,
    address: `${issuer}/assistant`
  }

}

/** Where an assistant finds out how to sign in. The standard puts what comes after the domain at the end. */

export function getResourceUrl( address: string ) {

  const { origin, pathname } = new URL( address )

  return `${origin}/.well-known/oauth-protected-resource${pathname}`

}
