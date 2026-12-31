import { images } from '#alchemy/images'
import { isImageNamed } from './image-state'
import { getStoredName } from '../../shared/files'
import { getUploadPath } from './uploads'
import { loadSite, describePage, findPageText } from './site-content'
import { findOwnEntries, findDescription } from './entries'
import { getFieldDefinitions } from './definitions'

import type { Entry } from './entries'
import type { H3Event } from 'h3'
import type { ImageUse, GalleryImage } from '../../types'

interface FoundImage {
  path:         string
  description?: string
}

/** A picture in a Markdown text, with its description. */

const PICTURES = /!\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*<?([^)\s>]+)/g

/** Any other address of a picture or file, such as in a link, or in a component a developer wrote. */

const ADDRESSES = /\/[^\s"'()<>]+\.(?:avif|gif|jpe?g|png|svg|webp|pdf|docx|xlsx|pptx)\b/gi

/**
 * Finds where the content shows each picture and links to each file, drafts included. The code of a page isn't
 * content, so what is only there isn't found.
 *
 * @returns the places by the path of the picture or file
 */

export async function findUploadUses( event: H3Event ) {

  const loaded = await loadSite( event )
  const uses   = new Map<string, ImageUse[]>()

  await Promise.all( loaded.flatMap( source => source.documents.map( async document => {

    const { name, title, isShared } = describePage( event, source, document )

    const text    = await findPageText( event, source, document )
    const entries = findOwnEntries( document, getFieldDefinitions( source.collection.schema ))
    const images  = [ ...entries.flatMap( entry => findInField( entry, entries )), ...text?.isOwn ? findInText( text.text ) : [] ]

    for ( const { path, description } of images )
      uses.set( path, [ ...uses.get( path ) ?? [], { name, title: title || undefined, isShared, description: description || undefined } ])

  })))

  return uses

}

/** Says where each picture or file is used, and whether an editor can delete it. */

export async function describeUploads( event: H3Event, uploads: GalleryImage[] ) {

  // Drafts are not shown to a developer who isn't signed in, so they aren't offered either

  const uses = await findUploadUses( event )

  return uploads.map( upload => {

    const places = uses.get( upload.path ) ?? []

    return { ...upload, uses: places, canDelete: ( upload.canDelete || ( !upload.isDraft && isFreeUpload( upload.path ))) && !places.length }

  })

}

/** Tells whether something was uploaded, and neither drafts nor code name it. */

function isFreeUpload( path: string ) {

  const name = getStoredName( path )

  return name !== undefined && path === getUploadPath( name ) && !images.fixed.includes( name ) && !isImageNamed( name )

}

function findInField({ field, value, definition }: Entry, entries: Entry[] ): FoundImage[] {

  if ( typeof value !== 'string' || !value )
    return []

  if ( definition.kind === 'markdown' )
    return findInText( value )

  // A link can lead to a file as well

  if ( definition.kind === 'file' || definition.kind === 'link' )
    return [{ path: value }]

  if ( definition.kind !== 'image' )
    return []

  const description = findDescription( field, entries )?.value

  return [{ path: value, description: typeof description === 'string' ? description : undefined }]

}

/** Finds the pictures and files in a Markdown text. */

export function findInText( text: string ): FoundImage[] {

  const pictures = [ ...text.matchAll( PICTURES ) ].map(([ , description = '', path = '' ]) => ({ path, description: description.replace( /\\(.)/g, '$1' ).trim() }))
  const others   = ( text.replace( PICTURES, '' ).match( ADDRESSES ) ?? [] ).map( path => ({ path }))

  return [ ...pictures, ...others ]

}
