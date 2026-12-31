import { isText } from '../shared/definitions'
import { isGroup } from '../shared/fields'
import { getSiteApp } from './pages'
import { describeImage } from './images'
import { getUploadedFile } from '../shared/files'
import { languages, getDefinition } from './state'
import { getLabel, getLanguage, describeValue } from './values'

import type { Draft, ContentPage, PublishIssue, ContentChange } from '../types'

/** What an editor did to a page as a whole. */

interface PageChange {
  path:   string
  title:  string
  action: 'create' | 'delete' | 'move'

  // Only for another address: the last part of both, and where links are changed too

  to?:    string
  from?:  string
  links?: ContentPage[]
}

/** Changes in one place, such as a page. */

interface ChangedPlace {
  key:    string
  name:   string
  drafts: Draft[]
}

/** Finds what an editor did to a page as a whole, instead of to a field of it. */

export function getPageChange({ field, value }: ContentChange ) {

  return field === '$page' ? value as PageChange : undefined

}

/** Finds the picture or file that was deleted as a whole, instead of taken out of a field. */

function getDeletedUpload({ field, value }: ContentChange ) {

  return field === '$image' ? ( value as { path: string }).path : undefined

}

/** Tells whether a draft is a rich text. Only what changed in it is shown. */

function isRichText({ field, collection }: ContentChange ) {

  return field === 'body' || getDefinition( collection, field )?.kind === 'markdown'

}

/** Reads the path of an image, which says more when it is seen. */

export function getImage( draft: ContentChange, value: unknown ) {

  const { field, collection } = draft

  const deleted = getDeletedUpload( draft )

  if ( deleted )
    return getUploadedFile( deleted ) ? undefined : deleted

  return typeof value === 'string' && getDefinition( collection, field )?.kind === 'image' ? value : undefined

}

/** Names what changed, where the words alone don't say it. */

export function getFieldName( draft: ContentChange ) {

  const { field, collection } = draft

  const change = getPageChange( draft )

  if ( change )
    return { move: 'Address', create: 'New', delete: 'Removed' }[change.action]

  if ( getDeletedUpload( draft ))
    return 'Removed'

  const definition = getDefinition( collection, field )

  if ( field === 'body' || isText( definition ))
    return undefined

  return field === 'published' ? 'Show on the site' : definition?.label ?? field

}

/** Names what changed, and where, for a list with changes from all over the site. */

export function getHeading( draft: ContentChange ) {

  const name = getFieldName( draft )

  if ( !name || getPageChange( draft ) || getDeletedUpload( draft ))
    return name

  // Many pages have the same fields

  return [ addLanguage( name, draft.collection ), getPageName( draft.id ) ].filter( Boolean ).join( ', ' )

}

/** Sorts drafts by where they are, each with a name for it. */

export function groupByPlace( drafts: Draft[] ) {

  const places = new Map<string, ChangedPlace>()

  for ( const draft of drafts ) {

    const { id, newPage, collection } = draft

    // The new page itself stands for everything on it

    if ( newPage?.id === id && newPage.collection === collection )
      continue

    // Pictures and files belong to no page

    const upload = getDeletedUpload( draft )
    const group  = upload && ( getUploadedFile( upload ) ? 'Files' : 'Pictures' )
    const key    = group ?? `${collection}/${id}`

    if ( !places.has( key ))
      places.set( key, { key, name: group ?? getPlaceName( draft ), drafts: [] })

    places.get( key )!.drafts.push( draft )

  }

  return [ ...places.values() ]

}

function getPlaceName({ id, collection }: ContentChange ) {

  const suffix = `_${languages.value[collection]?.replaceAll( '-', '_' )}`
  const name   = getLabel( collection.endsWith( suffix ) ? collection.slice( 0, -suffix.length ) : collection )

  return addLanguage([ name, getPageName( id ) ].filter( Boolean ).join( ', ' ), collection )

}

function getPageName( id: string ) {

  return id.match( /([^/]+)\.md$/ )?.[1]

}

/** Adds the language of a collection to a name. The main one goes without saying. */

export function addLanguage( name: string, collection: string ) {

  const language = getSiteApp().$i18n?.defaultLocale === languages.value[collection] ? undefined : getLanguage( collection )

  return language ? `${name} (${language})` : name

}

/** Says what was there before. A new text has nothing before it, and a list sums it up in one line. */

export function describeBefore( draft: ContentChange ) {

  const { base } = draft

  const change = getPageChange( draft )

  if ( change?.action === 'move' )
    return change.from

  if ( change || Array.isArray( draft.value ) || base === null || base === undefined || base === '' )
    return undefined

  return base === draft.value ? undefined : describeChange( draft, base )

}

/** @param value The draft's own value, or the one someone else published */

export function describeChange( draft: ContentChange, value: unknown ) {

  const { base, field, collection } = draft

  const change = getPageChange( draft )

  if ( change )
    return change.action === 'move' ? change.to! : change.title

  const upload = getDeletedUpload( draft )

  if ( upload )
    return describeImage( upload )

  if ( value === null || ( isRichText( draft ) && !value ))
    return 'Removed'

  // Only the parts that differ. Without any, it is about how they look.

  if ( isRichText( draft ))
    return value === base ? `${String( value )} (look, link or image)` : String( value )

  if ( Array.isArray( value ))
    return describeItems( Array.isArray( base ) ? base : [], value )

  return describeValue( getDefinition( collection, field ), value )

}

/** Names the pages where publishing another address changes the links too. The languages of a page count as one. */

export function describeLinks( draft: ContentChange ) {

  const names = ( getPageChange( draft )?.links ?? []).map( page => page.title || getLabel( page.name ))

  return names.length ? `Updates links on ${[ ...new Set( names ) ].join( ', ' )}` : undefined

}

/** Describes someone else's version of a draft that can't be published. */

export function describeOther( draft: Draft, { parts, theirs }: PublishIssue ) {

  if ( getPageChange( draft ))
    return 'Keep the page, as it is now'

  if ( parts )
    return parts.theirs || 'Removed'

  return theirs === null ? 'Removed' : describeChange( draft, theirs )

}

/** Sums up what is different in a list, such as "1 added, 2 changed". */

function describeItems( before: unknown[], after: unknown[] ) {

  const old     = new Map( before.map( item => [ getKey( item ), JSON.stringify( item ) ]))
  const current = new Map( after.map( item => [ getKey( item ), JSON.stringify( item ) ]))
  const kept    = [ ...current.keys() ].filter( key => old.has( key ))
  const order   = [ ...old.keys() ].filter( key => current.has( key ))

  const parts = [
    [ current.size - kept.length, 'added' ],
    [ old.size - kept.length, 'removed' ],
    [ kept.filter( key => old.get( key ) !== current.get( key )).length, 'changed' ]
  ]

  const texts = parts
    .filter(([ count ]) => count )
    .map(([ count, action ]) => `${count} ${action}` )

  if ( kept.join() !== order.join())
    texts.push( 'new order' )

  return texts.join( ', ' ) || 'Changed'

}

/** Single values have no id, so they stand for themselves. */

function getKey( item: unknown ) {

  return isGroup( item ) ? String( item.id ) : String( item )

}
