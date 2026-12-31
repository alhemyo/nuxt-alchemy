import { useNuxtApp } from '#imports'
import { getFileName } from '../shared/files'
import { describeImage } from './images'
import { timeZone, describeTimeZone } from './time-zone'
import { languages } from './state'

import type { FieldValue, FieldDefinition } from '../types'

interface SiteTexts {
  t:  ( key: string ) => string
  te: ( key: string ) => boolean
}

/** Names an option in the language of the page, as far as the project provides a name for it. */

export function getOptionLabel({ labels }: FieldDefinition, option: string ) {

  if ( typeof labels === 'object' )
    return labels[option] ?? option

  const { $i18n } = useNuxtApp() as { $i18n?: SiteTexts }
  const key       = `${labels}.${option}`

  return labels && $i18n?.te( key ) ? $i18n.t( key ) : option

}

/** Describes a value in words, for places without a control. */

export function describeValue( definition: FieldDefinition | undefined, value: unknown ): string {

  if ( Array.isArray( value ))
    return value.map( item => describeValue( definition?.fields?.[0], item )).join( ', ' )

  if ( definition?.kind === 'select' )
    return getOptionLabel( definition, String( value ))

  if ( definition?.kind === 'image' )
    return describeImage( String( value ))

  if ( definition?.kind === 'file' && value )
    return getFileName( String( value ))

  if ( definition?.kind === 'date' && value )
    return new Date( `${String( value )}T00:00:00Z` ).toLocaleDateString( undefined, { dateStyle: 'medium', timeZone: 'UTC' })

  if ( definition?.kind === 'timezone' && value )
    return describeTimeZone( String( value )).name

  // Read and shown by the same clock, so it stays as it was written

  if ( definition?.isAsWritten && value )
    return new Date( `${String( value ).slice( 0, 16 )}Z` ).toLocaleString( undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })

  if ( definition?.kind === 'datetime' )
    return new Date( String( value )).toLocaleString( undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: timeZone.value })

  // Only the words, without the signs around them

  if ( definition?.kind === 'markdown' )
    return String( value ).replace( /\]\([^)]*\)|^\s*(?:[-*+>#]+|\d+[.)])\s+|[*_[\]\\]/gm, '' ).replace( /\s+/g, ' ' ).trim() || 'Empty'

  if ( typeof value === 'boolean' )
    return value ? 'On' : 'Off'

  return String( value ) || 'Empty'

}

/** Invites to fill an empty field: "Add last day to book". */

export function getAddLabel({ label }: FieldDefinition ) {

  // Not for something like "FAQ"

  const isWord = /^\p{Lu}[\p{Ll}\s]/u.test( label )

  return `Add ${isWord ? label.charAt( 0 ).toLowerCase() + label.slice( 1 ) : label}`

}

/** `blog_posts` and `blogPosts` become "Blog posts". */

export function getLabel( name: string ) {

  const words = name
    .replace( /(?<=[a-z\d])[A-Z](?=[a-z])/g, letter => ` ${letter.toLowerCase()}` )
    .replace( /[_-]+/g, ' ' )

  return words.charAt( 0 ).toUpperCase() + words.slice( 1 )

}

/** A field with its value, and with the one of the main language while it isn't translated. */

export interface FieldPart {
  field:      string
  value:      FieldValue | undefined
  original?:  FieldValue
  definition: FieldDefinition
}

/** Names the language of a collection. Content that is the same in every language has none. */

export function getLanguage( collection: string ) {

  const locale = languages.value[collection]

  return locale && describeLocale( locale )

}

/** Turns `mk` into "Macedonian". */

export function describeLocale( locale: string ) {

  return new Intl.DisplayNames( 'en', { type: 'language' }).of( locale ) ?? locale

}
