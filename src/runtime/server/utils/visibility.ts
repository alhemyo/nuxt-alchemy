import { getProperty, followReference } from './schema'

import type { EditableCollection } from '../../types'

/** Name of the switch that a project can add to its pages. */

export const PUBLISHED_FIELD = 'published'

/** Tells whether the pages of a collection have the switch. */

export function hasPublishedSwitch({ schema, sources }: EditableCollection ) {

  const property = getProperty( followReference( schema, schema ), PUBLISHED_FIELD, schema )

  return property?.type === 'boolean' && sources.some( source => source.asset )

}

/** Tells whether only editors can see a page. Its main language decides, for every language. */

export function isHidden( document: object, collection: EditableCollection ) {

  return hasPublishedSwitch( collection ) && ( document as { published?: unknown }).published === false

}
