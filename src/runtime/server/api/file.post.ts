import { checkFile } from '../utils/check-file'
import { readUpload } from '../utils/read-upload'
import { assertOwnComputer } from '../utils/settings'
import { getEditor, requireEditor } from '../utils/session'
import { getQuery, defineEventHandler } from 'h3'
import { storeDownload, getDownloadPath } from '../utils/downloads'

/** Takes a file for visitors to download: as a draft, or into the public folder for a developer who isn't signed in. */

export default defineEventHandler( async event => {

  const givenName = String( getQuery( event ).name ?? '' )

  // The file code is left out of production builds, import included

  if ( import.meta.dev && !getEditor( event )) {

    assertOwnComputer( event )

    const file = checkFile( await readUpload( event, 'file' ), givenName )

    const { saveUpload } = await import( '../utils/image-files' )

    await saveUpload( file )

    return { path: getDownloadPath( file.name ) }

  }

  const editor = requireEditor( event )
  const file   = checkFile( await readUpload( event, 'file' ), givenName )

  storeDownload( file, editor )

  return { path: getDownloadPath( file.name ) }

})
