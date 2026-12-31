import { readPageNames } from './runtime/config/page-names'
import { existsSync, readFileSync } from 'node:fs'

import type { NuxtPage } from '@nuxt/schema'

interface PageRoute {
  path:    string
  /** Only with the i18n module, which makes a route for each language. */
  locale?: string
}

/**
 * Finds the addresses of the pages that load their content with `useAlchemyPage`, by the name of the content.
 *
 * Addresses with a part that changes, such as `/news/:slug`, are left out. Each page there has an address in its content.
 */

export function findPageRoutes( pages: NuxtPage[], parent = '' ): Record<string, PageRoute[]> {

  const result: Record<string, PageRoute[]> = {}

  for ( const { name, file, path, children = [] } of pages ) {

    const address = path.startsWith( '/' ) ? path : `${parent.replace( /\/$/, '' )}/${path}`.replace( /(.)\/$/, '$1' )
    const locale  = String( name ?? '' ).split( '___' )[1]
    const names   = file && existsSync( file ) && !/[:(*]/.test( address ) ? readPageNames( readFileSync( file, 'utf8' )) : []

    const nested = Object.entries( findPageRoutes( children, address ))

    for ( const [ item, routes ] of [ ...names.map( item => [ item, [{ path: address, ...locale && { locale } }] ] as const ), ...nested ])
      result[item] = [ ...result[item] ?? [], ...routes ]

  }

  return result

}
