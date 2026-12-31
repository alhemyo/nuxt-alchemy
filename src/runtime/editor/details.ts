import { shownFields, ownDocuments } from '../shared/shown'
import { ref, computed } from 'vue'
import { isUntranslated } from '../shared/translation'
import { findLocale, getSiteApp, currentPage, pageCollections } from './pages'
import { getField } from '../shared/fields'
import { getPageText } from './page-texts'
import { settings, definitions } from './state'

import type { PageDetails, FieldDefinition } from '../types'

/** Content behind the page that is open: the page itself, and data it shows. */

export const details = ref<PageDetails[]>([])

/** Which documents the page shows, to load their details again when that changes. */

export const shownDocuments = computed(() => {

  const names = [ ...shownFields.values(), ...ownDocuments.values() ].filter( item => !settings.value.includes( item.collection )).map( item => `${item.collection}:${item.id}` )

  return [ ...new Set( names ) ].sort()

})

let latestRequest = 0

export async function loadDetails() {

  const request = ++latestRequest

  const { path } = getSiteApp().$router.currentRoute.value

  const found = await $fetch<PageDetails[]>( '/api/_alchemy/details', { query: { path, shown: shownDocuments.value, locale: findLocale() } })

  // While a page changes, this runs several times. An older answer that comes later is about the page before.

  if ( request === latestRequest )
    details.value = found

}

const SEO_LABELS: Record<string, string> = { image: 'Picture', title: 'Title', description: 'Description' }

/** Fields of a document, by where the settings show them. */

interface FieldGroups {
  /** What search engines and shared links get. */
  seo:    FieldDefinition[]
  /** Everything else that can't be edited on the page itself. */
  others: FieldDefinition[]
}

export function groupFields( item: PageDetails ): FieldGroups {

  const { document, visibility } = item
  const { id, collection }       = document.$alchemy!

  const fields = definitions.value[collection] ?? []
  const shown  = [ ...shownFields.values() ].filter( item => item.id === id && item.collection === collection ).flatMap( item => item.fields )
  const seo    = [ 'title', 'description', 'image' ].flatMap( name => findSeoField( fields, name, 'path' in document ) ?? [] ).filter( definition => !shown.includes( definition.field ))

  const others = fields
    .filter( definition => !shown.includes( definition.field ))
    .filter( definition => !seo.some( item => item.field === definition.field ))
    .filter( definition => !isListShown( definition, document, shown ))
    .filter( definition => !visibility || definition.field !== 'published' )

  // The heading above says what they are for. Those of another page are edited there.

  return { others, seo: ( isOwnContent( item ) ? seo : []).map( definition => ({ ...definition, label: SEO_LABELS[definition.field.split( '.' ).at( -1 )!]! })) }

}

/**
 * Tells whether a page shows every value of a list itself, without `EditableList`. Only a list with a fixed number
 * of items can do without the settings, as nothing has to be added or removed there.
 */

function isListShown({ min, max, kind, field, fields = [] }: FieldDefinition, document: object, shown: string[] ) {

  if ( kind !== 'list' || !max || min !== max )
    return false

  const items = getField( document, field )

  return Array.isArray( items ) && items.length === max && items.every(({ id }) => fields.every( item => shown.includes( `${field}.${id}.${item.field}` )))

}

/** Tells whether a document is what the page is about, and not only shown on it. */

function isOwnContent({ isOwn, document }: PageDetails ) {

  const { id, collection } = document.$alchemy!

  return isOwn || [ ...ownDocuments.values() ].some( own => own.id === id && own.collection === collection )

}

/** A project can have separate ones for search engines. Otherwise they get those of the page. */

function findSeoField( fields: FieldDefinition[], name: string, isPage: boolean ) {

  return fields.find( item => item.field === `seo.${name}` ) ?? ( isPage && name !== 'image' ? fields.find( item => item.field === name ) : undefined )

}

/** Finds what search engines get while a field is empty, to show it as a suggestion. */

export function getSuggestion( document: PageDetails['document'], field: string ) {

  // Another language uses the picture of the main one, until it has its own

  if ( field === 'seo.image' ) {
    const shared = isUntranslated( document, field ) ? getField( document, field ) : undefined
    return typeof shared === 'string' ? shared : getPageText( 'image' )
  }

  if ( field.startsWith( 'seo.' ) && !( 'path' in document ))
    return getPageText( field === 'seo.title' ? 'title' : 'description' )

  const source = field === 'description' ? document.description : field.startsWith( 'seo.' ) ? document[field.slice( 4 )] : undefined

  return typeof source === 'string' ? source : undefined

}

// ---- [ PAGES LIKE THIS ONE ]

/** Where editors can add a page from here: next to a page of the same kind, or in the list of them. */

export const nearbyCollection = computed(() => {

  const { $router, $localePath } = getSiteApp()

  const { path } = $router.currentRoute.value

  return pageCollections.value.find(({ name, folder }) => {
    const list = folder.replace( /\/$/, '' ) || '/'
    return name === currentPage.value?.collection || path === ( $localePath?.( list ) ?? list )
  })

})

/** Tells whether the page that is open can be edited at all. One that is deleted can be brought back. */

export const isEditablePage = computed(() => ownDocuments.size > 0 || Boolean( currentPage.value?.isDeleted ))

/** Tells whether there is anything to show for the page that is open. */

export const hasPageSettings = computed(() => Boolean( currentPage.value ?? nearbyCollection.value ) || details.value.some( item => {
  const { seo, others } = groupFields( item )
  return Boolean( item.visibility ) || seo.length + others.length > 0
}))
