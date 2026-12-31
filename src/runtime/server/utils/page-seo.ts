import { SEO_WORDS } from '../../shared/seo'
import { setField } from '../../shared/fields'

import type { EditableCollection } from '../../types'

/**
 * Tells whether a collection is a page made from data, whose title and description for search engines are
 * fields that Alchemy added. A Markdown page uses its own title and description.
 */

export function hasOwnSeo({ isPage, sources }: EditableCollection ) {

  return Boolean( isPage ) && !sources.some( source => source.asset )

}

/** Prepares the main language for a page that isn't translated yet. The picture stays, the words don't. */

export function withoutWords<T extends object>( document: T ) {

  const result = structuredClone( document )

  for ( const field of SEO_WORDS )
    setField( result, field, null )

  return result

}
