import { getField } from '../../shared/fields'
import { renderText } from './render'
import { getFieldDefinitions } from './definitions'

import type { PageNode, Rendered, FieldDefinition, EditableCollection } from '../../types'

/**
 * Turns the Markdown fields of a document into what the page shows. Browsers don't get the code that could
 * do it.
 */

export async function addRendered<T extends object>( document: T, { schema }: EditableCollection ) {

  const definitions = getFieldDefinitions( schema )

  await Promise.all([
    renderFields( document, definitions ),
    ...definitions.filter( hasTexts ).map( list => renderItems( getField( document, list.field ), list ))
  ])

  return document

}

export function hasMarkdown({ schema }: EditableCollection ) {

  const definitions = getFieldDefinitions( schema )

  return definitions.some( definition => definition.kind === 'markdown' || hasTexts( definition ))

}

function hasTexts({ fields = [] }: FieldDefinition ) {

  return fields.some( field => field.kind === 'markdown' && field.field )

}

/** The same for the items of one list. */

export async function renderItems( items: unknown, { fields = [] }: FieldDefinition ) {

  if ( Array.isArray( items ))
    await Promise.all( items.map( item => renderFields( item, fields )))

}

async function renderFields( owner: unknown, definitions: FieldDefinition[] ) {

  const rendered = {} as Record<string, PageNode>

  await Promise.all( definitions.map( async ({ kind, field }) => {

    const value = kind === 'markdown' && field ? getField( owner, field ) : undefined

    if ( typeof value === 'string' && value.trim())
      rendered[field] = ( await renderText( value )).body

  }))

  if ( Object.keys( rendered ).length )
    ( owner as Rendered ).$rendered = rendered

}
