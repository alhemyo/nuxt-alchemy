import { hasText } from './markdown'
import { openFile } from './pages'
import { readFile } from 'node:fs/promises'
import { useStorage } from 'nitropack/runtime'
import { forgetPage, getPageState } from './page-state'
import { getLocations } from './locations'
import { findContentFile } from './files'
import { translateId, getMainCollection, getEditableCollection } from './collections'
import { forget, TEXT_FIELD, getPublishedValues } from './published'

import type { ContentFile } from './pages'
import type { DocumentRef, EditableCollection } from '../../types'

/** The Markdown text of a page as visitors see it. */

export interface PageText {
  text:      string
  file?:     ContentFile
  /** The text in the running build. Missing when the build has no file for the page. */
  built?:    string
  /** Text in the main language, for a translation. */
  original?: string
  /** False for a translation that still shows the main language. */
  isOwn:     boolean
}

/**
 * @param withDrafts Whether to look for pages that only editors see. What they changed in a text is a draft of its own.
 * @returns undefined when the page has no text of its own, and none in the main language
 */

export async function findText( reference: DocumentRef, withDrafts: boolean ): Promise<PageText | undefined> {

  const collection = getEditableCollection( reference.collection )
  const main       = getMainCollection( collection )
  const originalId = main && translateId( reference.id, collection, main )

  const [ file, source ] = await Promise.all([
    readPageFile( reference, withDrafts ),
    originalId ? findText({ id: originalId, collection: main.name }, withDrafts ) : undefined
  ])

  const built    = file?.text
  const original = source?.text
  const own      = findPublishedText( reference, built ) ?? built

  if ( hasText( own ) || ( own !== undefined && !hasText( original )))
    return { file, built, original, text: own!, isOwn: true }

  return original === undefined ? undefined : { file, built, original, text: original, isOwn: false }

}

/** Reads what was published since the build, unless the build has caught up. */

function findPublishedText( reference: DocumentRef, built: string | undefined ) {

  const published = getPublishedValues( reference ).find( item => item.field === TEXT_FIELD )

  if ( !published || typeof published.value !== 'string' )
    return undefined

  if ( built === undefined || published.superseded.includes( built ))
    return published.value

  forget( reference, TEXT_FIELD, published.value )

  return undefined

}

/** Reads the Markdown file of a page, also of one that no build has yet. */

export async function readPageFile( reference: DocumentRef, withDrafts: boolean ) {

  const { isGone, created } = getPageState( reference, withDrafts )

  if ( isGone )
    return undefined

  const built = await readBuiltFile( reference.id, getEditableCollection( reference.collection ))

  if ( !built )
    return created && openFile( reference.id, created.source )

  if ( created )
    forgetPage( reference )

  return built

}

/** Reads it from the build, or from the project's folder in development. */

async function readBuiltFile( id: string, { sources }: EditableCollection ) {

  if ( import.meta.dev ) {

    const path = await findContentFile( id, sources )

    return path?.endsWith( '.md' ) ? openFile( path, await readFile( path, 'utf8' )) : undefined

  }

  for ( const { path, source } of getLocations( id, sources )) {

    const storage = source.asset && path.endsWith( '.md' ) ? useStorage( `assets:${source.asset}` ) : undefined

    // As it is, because the usual way turns a text that looks like JSON into a value

    const content = await storage?.getItemRaw( path ) as string | Uint8Array | null | undefined

    if ( content !== null && content !== undefined )
      return openFile( path, typeof content === 'string' ? content : new TextDecoder().decode( content ))

  }

  return undefined

}
