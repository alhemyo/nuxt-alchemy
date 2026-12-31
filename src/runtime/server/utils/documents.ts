import { createError } from 'h3'
import { getFieldKind } from './definitions'
import { queryCollection } from '@nuxt/content/server'
import { getProperty, followReference } from './schema'
import { hideGenerated } from './generated'
import { getPageState, getCreatedIds } from './page-state'
import { findReader } from './readers'
import { isInUse, findById, prepareDocument } from './document'
import { translateId, findCollection, getMainCollection } from './collections'

import type { H3Event } from 'h3'
import type { Collections } from '@nuxt/content'
import type { ContentDocument } from './document'

import type {
  ListOrder,
  EditableName,
  EditableDocument,
  EditableCollection,
  EditableCollections
} from '../../types'

interface ListOptions<T> {
  /** Fields to sort by, the most important one first. Without it, the order of the files counts. */
  order?:    ListOrder<T>
  /** The most documents to return. */
  limit?:    number
  /** Language of the page. What isn't translated yet comes from the main language. */
  locale?:   string
  /** Whether to load the text of each page too. */
  withText?: boolean
  /** Also returns pages whose `published` is off, such as on a test site. What to do with them is up to you. */
  withHidden?: boolean
}

/** What Nuxt Content knows about every page, besides its text. */

const PAGE_COLUMNS = [ 'id', 'path', 'stem', 'meta', 'title', 'extension', 'navigation', 'description', 'seo' ]

/**
 * Lists the documents of a collection on the server, with pages that were published since the build.
 *
 * Editors get their drafts too. The rules of `getEditableDocument` apply here as well.
 */

export async function getEditableDocuments<K extends EditableName>( event: H3Event, name: K, { order, limit, locale, withText = false, withHidden }: ListOptions<EditableCollections[K]> = {}) {

  const reader = findReader( event )

  const { withDrafts } = reader

  const collection = findCollection( name, locale )
  const main       = getMainCollection( collection )

  const [ own, originals ] = await Promise.all([
    findAll( event, collection, withDrafts, withText ),
    main ? findAll( event, main, withDrafts, withText ) : []
  ])

  const translations = new Map( own.map( document => [ document.id, document ]))

  // The main language decides which pages there are. Some may exist in another language only.

  const pairs = originals.map( original => {
    const id        = translateId( original.id, main!, collection ) ?? ''
    const published = translations.get( id )
    translations.delete( id )
    return { original, published }
  })

  const parts     = [ ...pairs, ...[ ...translations.values() ].map( published => ({ published, original: undefined })) ]
  const documents = await Promise.all( parts.map( part => prepareDocument({ ...part, reader, collection, withHidden, isListed: true })))
  const found     = documents.filter( document => document !== null ) as ContentDocument[]

  // A changed text gives a page its body back

  if ( !withText && isPageCollection( collection ))
    found.forEach( document => delete document.body )

  return sortDocuments( found, order as Record<string, string> | undefined, collection ).slice( 0, limit ) as unknown as EditableDocument<EditableCollections[K]>[]

}

/** Loads everything in one language that isn't deleted, and what no build has yet. */

async function findAll( event: H3Event, collection: EditableCollection, withDrafts: boolean, withText: boolean ) {

  const query = queryCollection( event, collection.name as keyof Collections )

  // The texts are by far the largest part

  if ( !withText && isPageCollection( collection ))
    query.select( ...getColumns( collection ) as never[] )

  const built   = await query.all() as unknown as ContentDocument[]
  const known   = new Set( built.map( document => document.id ))
  const created = collection.hasPages ? getCreatedIds( collection.name, withDrafts ).filter( id => !known.has( id )) : []
  const added   = await Promise.all( created.map( id => findById( event, collection, id, withDrafts )))

  const current = built.filter( document => isInUse({ id: document.id, collection: collection.name }, withDrafts )).map( hideGenerated )

  return [ ...current, ...added ]
    .filter( document => document !== null )
    .filter( document => !getPageState({ id: document.id, collection: collection.name }, withDrafts ).isDeleted )

}

function isPageCollection({ sources }: EditableCollection ) {

  return sources.some( source => source.asset )

}

function getColumns({ schema }: EditableCollection ) {

  const fields = Object.keys( followReference( schema, schema )?.properties ?? {})

  return [ ...new Set([ ...PAGE_COLUMNS, ...fields ]) ].filter( column => column !== 'body' )

}

/** Sorts after everything else is known, because a draft can change what decides the order. */

function sortDocuments( documents: ContentDocument[], order: Record<string, string> = { stem: 'asc' }, collection: EditableCollection ) {

  const { schema, locale } = collection

  const collator = new Intl.Collator( locale )
  const root     = followReference( schema, schema )

  const rules = Object.entries( order ).map(([ field, direction ]) => {

    const isKnown = Object.hasOwn( root?.properties ?? {}, field ) || [ 'path', 'stem', 'title' ].includes( field )

    if ( !isKnown || ![ 'asc', 'desc' ].includes( direction ))
      throw createError({ statusCode: 400, message: `A list can't be sorted by "${field}".` })

    // Only words follow the alphabet of the language

    const isText = field === 'title' || getFieldKind( getProperty( root, field, schema )) === 'text'

    return { field, isText, sign: direction === 'desc' ? -1 : 1 }

  })

  return documents.toSorted(( a, b ) => {

    for ( const { sign, field, isText } of rules ) {

      const result = compare( a[field], b[field], sign, isText ? collator : undefined )

      if ( result )
        return result

    }

    return 0

  })

}

/** Documents without a value come last, in either direction. */

function compare( a: unknown, b: unknown, sign: number, collator?: Intl.Collator ) {

  const [ isEmpty, isOtherEmpty ] = [ a, b ].map( value => value === null || value === undefined || value === '' )

  if ( isEmpty || isOtherEmpty )
    return Number( isEmpty ) - Number( isOtherEmpty )

  if ( a === b )
    return 0

  return sign * ( collator ? collator.compare( String( a ), String( b )) : ( a as string ) < ( b as string ) ? -1 : 1 )

}
