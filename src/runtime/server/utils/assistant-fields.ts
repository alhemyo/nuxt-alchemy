import { findEntries } from './entries'
import { getFieldDefinitions } from './definitions'
import { getOriginal, isUntranslated } from '../../shared/translation'

import type { Entry } from './entries'
import type { Document, LoadedCollection } from './site-content'

/** A field as an assistant gets to know it. */

export interface AssistantField extends Entry {
  /** False when nobody wrote it: it shows the main language, or what is made from the text. */
  isOwn:       boolean
  /** Whether it is taken from the text of the page. */
  isGenerated: boolean
}

/** Lists the fields of a document, the ones in lists too. */

export function describeEntries({ collection }: LoadedCollection, document: Document ): AssistantField[] {

  const { generated = [] } = document.$alchemy!

  const definitions = getFieldDefinitions( collection.schema )

  // The items of a list follow with their own fields, so only an empty one has to be mentioned

  const empty = definitions
    .filter( item => item.kind === 'list' && !findEntries( document, [ item ]).length )
    .map( definition => ({ definition, value: [] as unknown, field: definition.field }))

  return [ ...findEntries( document, definitions ), ...empty ].map( entry => {

    const isGenerated = generated.includes( entry.field )
    const isBorrowed  = isUntranslated( document, entry.field ) && getOriginal( document, entry.field ) !== undefined

    return { ...entry, isGenerated, isOwn: !isGenerated && !isBorrowed }

  })

}
