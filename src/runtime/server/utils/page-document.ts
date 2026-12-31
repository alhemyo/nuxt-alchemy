import { openFile } from './pages'
import { readYaml } from './yaml'
import { renderText } from './render'
import { getPagePath, OLD_ADDRESSES } from './page-ids'
import { getFieldKind } from './definitions'
import { getProperty, followReference } from './schema'

import type { Generated } from './generated'
import type { EditableCollection } from '../../types'

/** Makes of a file what Nuxt Content will make of it in the next build. */

export async function createPageDocument( id: string, source: string, { schema }: EditableCollection ) {

  const file       = openFile( id, source )!
  const fields     = readYaml( file.fields ) ?? {}
  const root       = followReference( schema, schema )
  const properties = Object.keys( root?.properties ?? {})

  const { toc, body, ...found } = await renderText( file.text ?? '' )

  const seo = ( fields.seo ?? {}) as Record<string, unknown>

  // Kept apart from what is in the file, as for a page of the build

  const generated: Generated = {
    ...!fields.title && { title: found.title },
    ...!fields.description && { description: found.description },
    seo: [ 'title', 'description' ].filter( key => !seo[key] )
  }

  // What the file leaves out is empty, or has the value the schema names

  const values = properties.map( key => {
    const property = getProperty( root, key, schema )
    const start    = property?.default ?? ( getFieldKind( property ) === 'switch' && !property?.isOptional && !property?.isNullable ? false : null )
    return [ key, fields[key] ?? start ]
  })

  return {
    ...Object.fromEntries( values ) as Record<string, unknown>,
    id,
    title:       fields.title || null,
    description: fields.description || null,
    body:        { ...body, toc },
    path:        getPagePath( id ),
    stem:        id.replace( /\.md$/, '' ).split( '/' ).slice( 1 ).join( '/' ),
    extension:   'md',
    navigation:  fields.navigation ?? true,
    seo:         { title: null, description: null, ...seo },
    meta:        fields[OLD_ADDRESSES] === undefined ? {} : { [OLD_ADDRESSES]: fields[OLD_ADDRESSES] },
    $generated:  generated
  }

}
