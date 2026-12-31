import type { JsonSchema } from '../types'

/** What Alchemy adds to the settings of a site. It is filled in while someone develops the site. */

const TIME_ZONE: JsonSchema = { type: 'string', title: 'Time zone', editor: 'timezone' }

/** Name of the field, in the settings and in their file. */

export const TIME_ZONE_FIELD = 'timeZone'

/** Adds the field at the end. What the project says about its own counts more. */

export function addTimeZone( fields: Record<string, JsonSchema> ) {

  return { ...fields, [TIME_ZONE_FIELD]: { ...TIME_ZONE, ...fields[TIME_ZONE_FIELD] } }

}

/** Tells whether a schema has exact times somewhere. Times that stay as they are written need no time zone. */

export function hasMoments( schema: unknown ): boolean {

  if ( !schema || typeof schema !== 'object' )
    return false

  const { format, isLocal } = schema as JsonSchema

  return ( format === 'date-time' && !isLocal ) || Object.values( schema ).some( hasMoments )

}

/**
 * Finds the settings that get the time zone: the first ones that are the same in every language.
 *
 * @param getTranslations Names the same settings in other languages
 */

export function findTimeZonePlace( settings: string[], collections: Record<string, { type: string }>, getTranslations: ( name: string ) => string[] ) {

  return settings.find( name => collections[name]?.type === 'data' && !getTranslations( name ).some( item => collections[item] ))

}
