import type { DocumentRef } from '../types'

/**
 * Names a field for the page. Each element where it can be edited has this name, so others can find it: to show
 * a note beside it, or to open it.
 */

export function getSpotName({ id, collection }: DocumentRef, field: string ) {

  return encodeURIComponent( `${collection}/${id}/${field}` )

}

/** Marks an element as the place of some fields. An image has two: its path and its description. */

export function nameSpot( reference: DocumentRef, ...fields: ( string | undefined )[] ) {

  return { 'data-alchemy-fields': fields.filter( field => field !== undefined ).map( field => getSpotName( reference, field )).join( ' ' ) }

}

/** Finds where a field is now. The page counts before the editor's own forms. */

export function findSpot( name: string ) {

  const elements = [ ...document.querySelectorAll<HTMLElement>( `[data-alchemy-fields~="${name}"]` ) ].filter( element => element.getClientRects().length )

  return elements.find( element => !isInForm( element )) ?? elements[0]

}

/** Opens the folded parts of the page around a field, such as the answer to a question. */

export function unfoldSpot( name: string ) {

  const folded = document.querySelectorAll<HTMLDetailsElement>( `details:not( [open] ):has( [data-alchemy-fields~="${name}"] )` )

  folded.forEach( element => element.open = true )

}

/** Finds the place of a field, or of the list it is in. */

export function findNearestSpot( reference: DocumentRef, field: string ) {

  const keys = field.split( '.' )

  for ( let length = keys.length; length; length-- ) {

    const element = findSpot( getSpotName( reference, keys.slice( 0, length ).join( '.' )))

    if ( element )
      return element

  }

  return undefined

}

/** Tells whether an element belongs to the bar or a popover, not to the page. */

export function isInForm( element: Element ) {

  return element.closest( '.alchemy-ui' ) !== null

}
