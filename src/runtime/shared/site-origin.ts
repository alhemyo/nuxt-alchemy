import { useState, useRequestURL, useRuntimeConfig } from '#imports'

/**
 * Finds the public address of the site, because shared links need the whole address of a picture. The browser
 * gets it from the server, which may be known under another name behind a proxy.
 */

export function useSiteOrigin() {

  return useState( 'alchemy-origin', () => {

    const { alchemy } = useRuntimeConfig() as { alchemy?: { siteUrl?: string } }

    try {

      return new URL( alchemy?.siteUrl ?? '' ).origin

    }
    catch {

      // Not set, such as in development

      return useRequestURL().origin

    }

  })

}
