import { storeImage, getImagePath } from '../utils/images'
import { readUpload } from '../utils/read-upload'
import { convertImage } from '../utils/convert-image'
import { readEditQuery } from '../../shared/image-edits'
import { assertOwnComputer } from '../utils/settings'
import { getEditor, requireEditor } from '../utils/session'
import { getQuery, createError, defineEventHandler } from 'h3'

/** Takes an image from the editor, new or changed there: as a draft, or into the public folder for a developer who isn't signed in. */

export default defineEventHandler( async event => {

  const query        = getQuery( event )
  const edit         = query.crop === undefined ? undefined : readEditQuery( query )
  const isForSharing = query.for === 'sharing'

  // The file code is left out of production builds, import included

  if ( import.meta.dev && !getEditor( event )) {

    assertOwnComputer( event )
    assertEdit()

    const image = await convertImage( await readUpload( event, 'image' ), isForSharing, edit )

    const { saveUpload } = await import( '../utils/image-files' )

    await saveUpload( image )

    return { path: getImagePath( image.name ) }

  }

  const editor = requireEditor( event )

  assertEdit()

  const image = await convertImage( await readUpload( event, 'image' ), isForSharing, edit )

  storeImage( image, editor )

  return { path: getImagePath( image.name ) }

  function assertEdit() {

    if ( query.crop !== undefined && !edit )
      throw createError({ statusCode: 400, message: 'This part of the picture can\'t be used.' })

  }

})
