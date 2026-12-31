import { inject, provide } from 'vue'
import { getSiteApp } from './pages'
import { suggestSlug } from '../shared/addresses'
import { languages } from './state'
import { contentVersion } from './content'

import type { InjectionKey } from 'vue'
import type { SitePage } from '../types'

const LOCALE: InjectionKey<() => string | undefined> = Symbol( 'locale' )

/** Pages by language, until the content changes. */

const known = new Map<string, Promise<SitePage[]>>()

let knownVersion = 0

/** Says in which language the links below a component are, by the collection they are saved in. */

export function provideLinkLocale( getCollection: () => string ) {

  provide( LOCALE, () => languages.value[getCollection()] )

}

export function useLinkLocale() {

  return inject( LOCALE, () => undefined )

}

/** Lists the pages of the site in one language. Without one, the main language counts. */

export function loadSitePages( locale?: string ) {

  if ( knownVersion !== contentVersion.value )
    known.clear()

  knownVersion = contentVersion.value

  const key   = locale ?? ''
  const pages = known.get( key ) ?? findPages( locale )

  known.set( key, pages )
  pages.catch(() => known.delete( key ))

  return pages

}

async function findPages( locale?: string ) {

  const { $i18n, $router, $localePath } = getSiteApp()

  const language = locale ?? $i18n?.defaultLocale
  const content  = await $fetch<SitePage[]>( '/api/_alchemy/links', { query: { locale: language } })

  // Not all content has a page of its own

  const pages = content
    .map( page => ({ ...page, path: $localePath?.( page.path, language ) ?? page.path }))
    .filter( page => $router.resolve( page.path ).matched.length )

  const others = getFixedPages( language ).filter( page => !pages.some( item => item.path === page.path ))

  return [ ...others, ...pages ]

}

/** Finds pages the developer made, such as the homepage. They have no title that Alchemy knows. */

function getFixedPages( locale?: string ): SitePage[] {

  return getSiteApp().$router.getRoutes().flatMap( route => {

    // With several languages, the name ends with its own: `about___en`

    const [ name, language ] = String( route.name ?? '' ).split( '___' )

    if ( !name || route.redirect || /[:(*]/.test( route.path ) || ( language && language !== locale ))
      return []

    const words = name === 'index' ? 'home' : route.path.split( '/' ).filter( Boolean ).at( -1 ) ?? name

    return [{ path: route.path, title: describeName( words ) }]

  }).sort(( a, b ) => a.path.length - b.path.length )

}

/** `opening-hours` becomes "Opening hours". */

function describeName( name: string ) {

  const words = decodeURIComponent( name ).replace( /[_-]+/g, ' ' )

  return words.charAt( 0 ).toUpperCase() + words.slice( 1 )

}

/** Finds pages by a part of their title or address. Latin letters find Cyrillic titles too. */

export function searchPages( pages: SitePage[], text: string ) {

  const words = text.toLowerCase().split( /\s+/ ).filter( Boolean )

  const found = pages.filter(({ path, title }) => {
    const target = `${title} ${path} ${suggestSlug( title )}`.toLowerCase()
    return words.every( word => target.includes( word ))
  })

  // Titles that start with it are the most likely ones

  const isLikely = ({ title }: SitePage ) => title.toLowerCase().startsWith( words.join( ' ' ))

  return [ ...found.filter( isLikely ), ...found.filter( page => !isLikely( page )) ]

}
