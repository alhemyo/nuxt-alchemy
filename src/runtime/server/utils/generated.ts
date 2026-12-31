import type { ContentDocument } from './document'

/**
 * What Nuxt Content made up, because the file doesn't say it: the title and description come from the text,
 * and those for search engines repeat them.
 */

export interface Generated {
  title?:       string
  description?: string
  /** Names of the values in `seo` that only repeat the page's own. */
  seo?:         string[]
}

/** While a document is prepared, these are kept apart. Only what someone wrote can be compared and changed. */

export type WithGenerated = Record<string, unknown> & { $generated?: Generated }

const FIELDS = [ 'title', 'description' ] as const

/** Takes what was made up out of a document from the build, where the module noted it. */

export function hideGenerated( document: ContentDocument ) {

  const { alchemy, ...meta } = ( document.meta ?? {}) as { alchemy?: Generated }

  if ( !alchemy )
    return document

  const result = { ...document, meta, $generated: alchemy } as ContentDocument

  for ( const field of FIELDS ) {
    if ( alchemy[field] !== undefined )
      result[field] = null
  }

  if ( result.seo )
    result.seo = { ...result.seo, ...Object.fromEntries(( alchemy.seo ?? []).map( field => [ field, null ])) }

  return result

}

/**
 * Fills in what nobody wrote. The values for search engines follow the page, so they are never older than it.
 *
 * @returns the paths of the fields that were filled
 */

export function showGenerated( document: object ) {

  const target = document as WithGenerated
  const seo    = target.seo as Record<string, unknown> | null | undefined
  const filled = [] as string[]

  for ( const field of FIELDS ) {
    if ( isEmpty( target[field] ) && target.$generated?.[field] !== undefined ) {
      target[field] = target.$generated[field]
      filled.push( field )
    }
  }

  // Data has no such values, unless the project adds them

  if ( seo && target.$generated ) {
    for ( const field of FIELDS.filter( item => isEmpty( seo[item] ))) {
      seo[field] = target[field]
      filled.push( `seo.${field}` )
    }
  }

  delete target.$generated

  return filled

}

/**
 * Tells whether an editor saw a value that the file doesn't have, because it was made from the text. Changing
 * it is then no conflict.
 */

export function isFromText({ id, field }: { id: string, field: string }, current: unknown ) {

  return current === null && id.endsWith( '.md' ) && /^(seo\.)?(title|description)$/.test( field )

}

function isEmpty( value: unknown ) {

  return value === null || value === undefined || value === ''

}
