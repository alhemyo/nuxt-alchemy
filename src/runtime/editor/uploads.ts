import { getStoredName } from '../shared/files'

/**
 * Deletes an uploaded picture or file that nothing uses. A published one goes with the next publication.
 *
 * @throws {Error} with a message for the editor
 */

export async function deleteUpload( path: string ) {

  try {

    await $fetch( '/api/_alchemy/file', { method: 'DELETE', body: { path } })

  }
  catch ( error ) {

    const { data } = error as { data?: { message?: string } }

    throw new Error( data?.message ?? 'Could not delete this. Try again.', { cause: error })

  }

}

/**
 * Takes back that a published picture or file was deleted.
 *
 * @throws {Error} with a message for the editor
 */

export async function keepUpload( path: string ) {

  try {

    await $fetch( '/api/_alchemy/draft', { method: 'DELETE', body: { id: getStoredName( path ), field: '$image', collection: '$images' } })

  }
  catch ( error ) {

    throw new Error( 'Couldn\'t undo this. Try again in a moment.', { cause: error })

  }

}
