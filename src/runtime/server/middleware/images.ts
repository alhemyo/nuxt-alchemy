import { getStore } from '../utils/store'
import { seesDrafts } from '../utils/readers'
import { getUploadPath } from '../utils/uploads'
import { isShareImage } from '../../shared/images'
import { findStoredImage } from '../utils/images'
import { getFileType, getStoredName } from '../../shared/files'
import { defineEventHandler, setResponseHeaders } from 'h3'

/**
 * Serves uploaded images and files that the running build doesn't have yet. Its own files are served before this.
 *
 * Drafts are for editors and their preview links. For anyone else, they don't exist.
 */

export default defineEventHandler( async event => {

  const path = event.path.split( '?' )[0]!
  const name = getStoredName( path )

  if ( !name || path !== getUploadPath( name ) || ![ 'GET', 'HEAD' ].includes( event.method ))
    return

  const known = findStoredImage( name )

  // Another server may have stored it just now

  if ( !known && seesDrafts( event ))
    await getStore().refresh()

  const upload = known ?? findStoredImage( name )

  if ( !upload || ( !upload.version && !seesDrafts( event )))
    return

  const data = await getStore().uploads.read( name )

  // Deleted in this very moment

  if ( !data )
    return

  // The name changes with what is in it, so a published one never does

  setResponseHeaders( event, {
    'content-type':           getFileType( path ) ?? ( isShareImage( path ) ? 'image/jpeg' : 'image/webp' ),
    'cache-control':          upload.version ? 'public, max-age=31536000, immutable' : 'private, no-store',
    'x-content-type-options': 'nosniff'
  })

  return Buffer.from( data )

})
