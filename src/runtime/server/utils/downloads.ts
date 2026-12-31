import { images, downloads } from '#alchemy/images'
import { findDownloads } from '../../shared/image-files'
import { isFileName, getUploadedFile } from '../../shared/files'
import { keepImage, isMarkedDeleted, getDeletedImages } from './image-state'
import { removeUnused, addStoredImage, findStoredImage, getStoredUploads } from './images'

import type { Editor } from './session'
import type { CheckedFile } from './check-file'
import type { GalleryImage } from '../../types'

/** Files other than pictures, which visitors can download. They are stored next to the pictures. */

export function getDownloadPath( name: string ) {

  return `${downloads.path}/${name}`

}

/** Keeps an uploaded file as a draft, unless the site has the same one already. */

export function storeDownload( file: CheckedFile, editor: Editor ) {

  removeUnused()

  // Whoever uploads a file again wants to have it

  keepImage( file.name )

  if ( !isInProject( getDownloadPath( file.name )))
    addStoredImage( file, editor )

}

/** Tells whether the site has a file, or an editor uploaded it. */

export function isKnownDownload( path: string ) {

  const name = getUploadedFile( path )

  return isInProject( path ) || Boolean( name && path === getDownloadPath( name ) && findStoredImage( name ) && !isMarkedDeleted( name ))

}

/** Lists the files an editor can choose from: uploads first, the newest on top, then the project's own. */

export function getDownloads( hasUploads: boolean ): GalleryImage[] {

  const uploads = hasUploads ? getStoredUploads().filter( upload => isFileName( upload.name )) : []
  const stored  = uploads.map(({ name, version, canDelete }) => ({ path: getDownloadPath( name ), isDraft: !version, canDelete }))
  const files   = getProjectFiles( hasUploads ).filter( path => !stored.some( file => file.path === path ))

  return [ ...stored, ...files.map( path => ({ path, isDraft: false })) ]

}

function isInProject( path: string ) {

  return getProjectFiles().includes( path )

}

/** Lists the files that are part of the site. A development server finds new ones right away. */

function getProjectFiles( withDrafts = true ) {

  const files   = images.publicFolder ? findDownloads( images.publicFolder ) : downloads.files
  const deleted = new Set([ ...getDeletedImages( withDrafts ) ].map( getDownloadPath ))

  // Until the next build, deleted ones are still there

  return files.filter( path => !deleted.has( path ))

}
