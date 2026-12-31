import { settings, definitions } from './state'
import { ref, computed } from 'vue'
import { isMoment, isTimeZone } from '../shared/dates'

import type { DocumentRef, FieldDefinition, EditableDocument } from '../types'

/** The one that was chosen for the site. */

const chosen = ref<string>()

/** Where it is kept. Missing on a site without exact times. */

const place = ref<DocumentRef & { field: string }>()

/** Where the editor is. Only a suggestion, because another editor may be somewhere else. */

export const ownTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

/** Exact times are entered and shown as clocks in this time zone show them. */

export const timeZone = computed(() => chosen.value ?? ownTimeZone )

// ---- [ THE ONE OF THE SITE ]

/** Reads the time zone of the site, which can change whenever someone saves or publishes. */

export async function loadTimeZone() {

  const collection = settings.value.find( name => findField( name ))

  if ( !collection )
    return

  const { field }  = findField( collection )!
  const document   = await $fetch<EditableDocument<Record<string, unknown>>>( '/api/_alchemy/document', { query: { collection } })
  const value      = document[field]

  chosen.value = typeof value === 'string' && isTimeZone( value ) ? value : undefined
  place.value  = document.$alchemy && { id: document.$alchemy.id, field, collection }

}

/** Uses a time zone that was just saved, before the content is loaded again. */

export function useTimeZone( value: string ) {

  chosen.value = value

}

function findField( collection: string ) {

  return definitions.value[collection]?.find( definition => definition.kind === 'timezone' )

}

/**
 * Prepares the change that keeps the editor's time zone for the site, together with its first exact time.
 *
 * @returns undefined when the site has one already, or when the value needs none
 */

export function getFirstTimeZone( collection: string, value: unknown ) {

  const isNeeded = place.value && !chosen.value && hasExactTime( definitions.value[collection] ?? []) && holdsMoment( value )

  return isNeeded ? { ...place.value!, value: ownTimeZone, previous: null } : undefined

}

function hasExactTime( fields: FieldDefinition[] ): boolean {

  return fields.some( field => ( field.kind === 'datetime' && !field.isAsWritten ) || hasExactTime( field.fields ?? []))

}

/** Looks into the values of a new item or page too. */

function holdsMoment( value: unknown ): boolean {

  if ( value && typeof value === 'object' )
    return Object.values( value ).some( holdsMoment )

  return typeof value === 'string' && isMoment( value )

}

// ---- [ NAMES ]

export interface TimeZoneOption {
  id:     string
  name:   string
  region: string
}

/** Cities that browsers still list under an older name. */

const NEW_NAMES: Record<string, string> = {
  Kiev:     'Kyiv',
  Truk:     'Chuuk',
  Saigon:   'Ho Chi Minh City',
  Ponape:   'Pohnpei',
  Faeroe:   'Faroe',
  Godthab:  'Nuuk',
  Rangoon:  'Yangon',
  Calcutta: 'Kolkata',
  Katmandu: 'Kathmandu'
}

/** Turns `America/New_York` into "New York", in "America". */

export function describeTimeZone( id: string ): TimeZoneOption {

  const parts = id.split( '/' ).map( part => part.replaceAll( '_', ' ' ))
  const city  = parts.pop()!

  return { id, name: NEW_NAMES[city] ?? city, region: parts.reverse().join( ', ' ) }

}

/** Lists every time zone by the name of its city. */

export function listTimeZones() {

  // Not every browser counts UTC as one

  return [ ...new Set([ 'UTC', ...Intl.supportedValuesOf( 'timeZone' ) ]) ]
    .map( describeTimeZone )
    .sort(( a, b ) => a.name.localeCompare( b.name, 'en' ))

}

/** Finds time zones by city or region. Cities that start with the words come first. */

export function searchTimeZones( options: TimeZoneOption[], words: string ) {

  const text = simplify( words )

  // The older name of a city is only in the id

  const found = options.filter( ({ id, name, region }) => simplify( `${name} ${region} ${id}` ).includes( text ))

  return [
    ...found.filter( option => simplify( option.name ).startsWith( text )),
    ...found.filter( option => !simplify( option.name ).startsWith( text ))
  ]

}

function simplify( text: string ) {

  return text.normalize( 'NFD' ).replace( /\p{M}/gu, '' ).replaceAll( '_', ' ' ).trim().toLowerCase()

}
