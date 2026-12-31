import { images } from '#alchemy/images'
import { getStore } from './store'
import { createError } from 'h3'
import { isFileName, getUploadWord } from '../../shared/files'
import { getUploadName } from '../../shared/images'
import { keepImage, isMarkedDeleted, getDeletedImages } from './image-state'
import { findImageFiles } from '../../shared/image-files'

import type { Editor } from './session'
import type { GalleryImage } from '../../types'
import type { StoredUpload } from './store'
import type { ConvertedImage } from './convert-image'

const MONTH = 1000 * 60 * 60 * 24 * 30

/** Lists the images that are part of the site. A development server finds new ones right away. */

function getProjectImages( withDrafts = true ) {

  const files   = images.publicFolder ? findImageFiles( images.publicFolder ) : images.files
  const deleted = new Set([ ...getDeletedImages( withDrafts ) ].map( getImagePath ))

  // Until the next build, their files are still there

  return files.filter( path => !deleted.has( path ))

}

export function getImagePath( name: string ) {

  return `${images.path}/${name}`

}

/** Keeps an uploaded image as a draft, unless the site has the same one already. */

export function storeImage({ name, data }: ConvertedImage, editor: Editor ) {

  removeUnused()

  // Whoever uploads a picture again wants to have it

  keepImage( name )

  if ( getProjectImages().includes( getImagePath( name )))
    return

  addStoredImage({ name, data }, editor )

}

/** Keeps a picture, or another file, as a draft. */

export function addStoredImage({ name, data }: { name: string, data: Uint8Array }, editor: Editor ) {

  // The same picture again has the same name. It counts as new, so it isn't cleaned up too early.

  getStore().uploads.add({ name, data, editorName: editor.name, editorEmail: editor.email })

}

/** Drops uploads that nobody used for a month. */

export function removeUnused() {

  const { uploads, runTogether } = getStore()

  const isOld = ({ createdAt }: StoredUpload ) => createdAt < Date.now() - MONTH

  runTogether(() => uploads.list().filter( upload => isOld( upload ) && isUnused( upload )).forEach( upload => uploads.remove( upload.name )))

}

/** Deletes an upload that isn't published. Checked in the same step, as someone may choose it in this very moment. */

export function deleteStoredImage( name: string ) {

  const { uploads, runTogether } = getStore()

  runTogether(() => {

    const upload = uploads.find( name )

    if ( !upload || !isUnused( upload ))
      throw createError({ statusCode: 409, message: `This ${getUploadWord( name )} is used, or it was deleted already.` })

    uploads.remove( name )

  })

}

export function findStoredImage( name: string ) {

  return getStore().uploads.find( name )

}

/** Lists uploads that aren't in the build yet, the newest on top. */

export function getStoredUploads() {

  return getStore().uploads.list()
    .filter( upload => !isMarkedDeleted( upload.name ))
    .map( upload => ({ ...upload, canDelete: isUnused( upload ) }))

}

/** Lists what an editor can choose from: uploads first, the newest on top, then the project's own. */

export function getGallery( hasUploads: boolean ) {

  const uploads = hasUploads ? getStoredUploads().filter( upload => !isFileName( upload.name )) : []
  const stored  = uploads.map<GalleryImage>(({ name, version, canDelete }) => ({ path: getImagePath( name ), isDraft: !version, canDelete }))
  const known   = new Set( stored.map( image => image.path ))
  const files   = getProjectImages( hasUploads ).filter( path => !known.has( path )).map<GalleryImage>( path => ({ path, isDraft: false }))

  // Those editors uploaded earlier are more likely wanted than logos and icons

  return [
    ...stored,
    ...files.filter( image => getUploadName( image.path )),
    ...files.filter( image => !getUploadName( image.path ))
  ]

}

/** Tells whether the site has an image, or an editor uploaded it. One that is marked as deleted doesn't count. */

export function isKnownImage( path: string ) {

  if ( getProjectImages().includes( path ))
    return true

  const name = getUploadName( path )

  return Boolean( name && path === getImagePath( name ) && findStoredImage( name ) && !isMarkedDeleted( name ))

}

/** Tells whether nothing shows an upload. Drafts of texts, lists and new pages hold its address somewhere inside. */

function isUnused({ name, version }: StoredUpload ) {

  return !version && !getStore().drafts.list({ containing: name }).length

}
