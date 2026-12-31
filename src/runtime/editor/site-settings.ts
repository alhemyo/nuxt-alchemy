import { hasWords } from '../shared/definitions'
import { languages, getDefinition } from './state'

import type { EditableDocument } from '../types'

type SettingsDocument = EditableDocument<Record<string, unknown>>

/** Settings that belong together, such as an address, with a document for each language they have. */

export interface SettingsGroup {
  name:      string
  documents: { locale?: string, collection: string, document: SettingsDocument }[]
}

/** Puts the languages of the same settings together. Those that are the same in every language have one document. */

export function groupSettings( documents: SettingsDocument[] ) {

  const groups = new Map<string, SettingsGroup>()

  for ( const document of documents ) {

    if ( !document.$alchemy )
      continue

    const { collection } = document.$alchemy

    const locale = languages.value[collection]
    const name   = getGroupName( collection, locale )
    const group  = groups.get( name ) ?? { name, documents: [] }

    group.documents.push({ locale, document, collection })
    groups.set( name, group )

  }

  return [ ...groups.values() ]

}

/** Leaves out the language: `office` for `office_pt_BR`. The main language may already do without. */

function getGroupName( collection: string, locale = '' ) {

  const ending = `_${locale.replaceAll( '-', '_' )}`

  return locale && collection.endsWith( ending ) ? collection.slice( 0, -ending.length ) : collection

}

/** Tells whether words are still shown in the main language. Dates, numbers and choices follow it on purpose. */

export function hasUntranslated({ $alchemy }: SettingsDocument ) {

  return $alchemy?.missing?.some( field => hasWords( getDefinition( $alchemy.collection, field ))) ?? false

}
