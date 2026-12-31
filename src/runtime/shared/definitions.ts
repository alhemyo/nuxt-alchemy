import type { FieldDefinition } from '../types'

/** Finds what the schema says about a field. Inside a list, the path has the item's id: `faq.k3x9.question`. */

export function findDefinition( definitions: FieldDefinition[], field: string ) {

  const exact = definitions.find( definition => definition.field === field )

  if ( exact )
    return exact

  const list = definitions.find( definition => definition.kind === 'list' && field.startsWith( `${definition.field}.` ))
  const rest = field.slice(( list?.field.length ?? 0 ) + 1 ).split( '.' ).slice( 1 ).join( '.' )

  return list?.fields?.find( definition => definition.field === rest )

}

/** Tells whether a field holds words. Dates, numbers and choices have nothing to translate. */

export function isText( definition: FieldDefinition | undefined ) {

  return [ 'text', 'textarea', 'markdown' ].includes( definition?.kind ?? '' )

}

/** Tells whether there are words in a field, or in the items of a list. */

export function hasWords( definition: FieldDefinition | undefined ): boolean {

  return isText( definition ) || ( definition?.fields?.some( hasWords ) ?? false )

}
