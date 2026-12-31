import { posix } from 'node:path'
import { images } from '#alchemy/images'
import { addDraft } from './drafts'
import { getStore } from './store'
import { createError } from 'h3'
import { getStoredName, getUploadWord } from '../../shared/files'
import { findUploadUses } from './image-uses'
import { getHead, readCommit, listCommits, getGitHubApp, readRepositoryBytes } from './github'
import { addStoredImage } from './images'
import { isKnown, getUploadFile, getUploadPath, createLostError } from './uploads'
import { IMAGES, keepImage, IMAGE_FIELD, isImageNamed, isMarkedDeleted } from './image-state'

import type { Editor } from './session'
import type { H3Event } from 'h3'
import type { GitHubApp } from './github'

/** Marks a published image or file as deleted. Its file stays until that is published. */

export async function deletePublishedUpload( event: H3Event, name: string, editor: Editor ) {

  const isUsed = await isUploadUsed( event, name )

  // Checked in the same step, as someone may choose it in this very moment

  getStore().runTogether(() => {

    if ( isUsed || isImageNamed( name ) || !isKnown( getUploadPath( name )))
      throw createError({ statusCode: 409, message: `This ${getUploadWord( name )} is used, or it was deleted already.` })

    addDraft({ id: name, field: IMAGE_FIELD, collection: IMAGES }, { action: 'delete' }, editor )

  })

}

/** Tells whether the content editors see has an image or file, or something that only developers change. */

export async function isUploadUsed( event: H3Event, name: string ) {

  return images.fixed.includes( name ) || ( await findUploadUses( event )).has( getUploadPath( name ))

}

/**
 * Makes deleted images and files available again, before content that shows them comes back.
 *
 * One that was deleted from the repository is loaded from its history. It is a draft then, so the next
 * publication adds its file again. Refuses without changing anything when one can't be found.
 */

export async function bringBackUploads( event: H3Event, paths: string[], editor: Editor ) {

  const names = [ ...new Set( paths.flatMap( path => getStoredName( path ) ?? [] )) ]
  const lost  = names.filter( name => !isMarkedDeleted( name ) && !isKnown( getUploadPath( name )))

  const app   = lost.length ? getGitHubApp( event ) : undefined
  const found = await Promise.all( lost.map( async name => ({ name, data: app && await loadUpload( app, name ) })))

  const gone = found.find( upload => !upload.data )

  if ( gone )
    throw createLostError( gone.name )

  names.forEach( keepImage )

  for ( const { name, data } of found )
    addStoredImage({ name, data: data! }, editor )

}

/** Reads an upload from the repository, or from the version before it was deleted there. */

async function loadUpload( app: GitHubApp, name: string ) {

  const path = posix.join( app.folder, getUploadFile( name ) )

  try {

    const { commit } = await getHead( app )
    const current    = await readRepositoryBytes( app, path, commit )

    if ( current )
      return current

    const [ last ] = await listCommits( app, path, 1, 1 )
    const parent   = last && ( await readCommit( app, last.version ))?.parent

    return parent ? await readRepositoryBytes( app, path, parent ) : undefined

  }
  catch ( error ) {

    if (( error as { statusCode?: number }).statusCode !== 502 )
      throw error

    throw createError({ statusCode: 502, message: `The ${getUploadWord( name )} couldn't be loaded again. Try again in a moment.` })

  }

}
