/** Hosts such as Netlify and Vercel refuse anything larger than 4.5 MB. A smaller photo also gets there sooner. */

const MAX_BYTES = 4 * 1024 * 1024

/** The server keeps no more than this. */

const SERVER_SIDE = 2400

/** Longest sides to try. A part that is cut out later should stay sharp, and a phone can't draw much more than this. */

const SIDES      = [ SERVER_SIDE, 1800, 1200 ]
const EDIT_SIDES = [ 4000, 3200, SERVER_SIDE, 1800, 1200 ]

const QUALITY = 0.92

/** Finds the size of a picture that has to fit. It never gets larger. */

export function fitSize( width: number, height: number, side: number ) {

  const scale = Math.min( 1, side / Math.max( width, height ))

  return { width: Math.max( 1, Math.round( width * scale )), height: Math.max( 1, Math.round( height * scale )) }

}

/**
 * Makes a large photo smaller before it is sent. The server checks and converts it either way.
 *
 * @param isEdited Whether only a part of it may be used
 * @returns the same file when it is small enough, or when only the server can tell what is wrong with it
 */

export async function shrinkImage( file: Blob, isEdited = false ) {

  if ( file.size <= MAX_BYTES || await isMoving( file ))
    return file

  const url   = URL.createObjectURL( file )
  const image = new Image()

  try {

    image.src = url

    await image.decode()

    let smallest: Blob = file

    for ( const side of isEdited ? EDIT_SIDES : SIDES ) {

      const drawn = await draw( image, side, file.type )

      if ( drawn && drawn.size < smallest.size )
        smallest = drawn

      if ( smallest.size <= MAX_BYTES )
        break

    }

    return smallest

  }
  catch {

    return file

  }
  finally {

    URL.revokeObjectURL( url )

  }

}

/** Draws the picture the right way up, without anything else that the file says. */

async function draw( image: HTMLImageElement, side: number, type: string ) {

  const { width, height } = fitSize( image.naturalWidth, image.naturalHeight, side )

  const canvas = Object.assign( document.createElement( 'canvas' ), { width, height })
  const pen    = canvas.getContext( '2d' )

  if ( !pen )
    return undefined

  pen.imageSmoothingQuality = 'high'
  pen.drawImage( image, 0, 0, width, height )

  // A JPEG would lose what is transparent. Safari can't write WebP, and makes a PNG instead.

  const isOpaque = type === 'image/jpeg' || !hasTransparency( pen, width, height )
  const drawn    = await new Promise<Blob | null>( done => canvas.toBlob( done, isOpaque ? 'image/jpeg' : 'image/webp', QUALITY ))

  // A phone keeps the memory of a canvas for a while, unless it is empty

  canvas.width = canvas.height = 0

  return drawn

}

function hasTransparency( pen: CanvasRenderingContext2D, width: number, height: number ) {

  const { data } = pen.getImageData( 0, 0, width, height )

  for ( let index = 3; index < data.length; index += 4 ) {
    if ( data[index]! < 255 )
      return true
  }

  return false

}

/** Drawing would leave only the first picture of a moving one. The server explains that those can't be used. */

async function isMoving( file: Blob ) {

  if ( file.type !== 'image/webp' )
    return false

  // The second bit of this byte says so, in every WebP that can move

  const header = new Uint8Array( await file.slice( 12, 21 ).arrayBuffer())

  return String.fromCharCode( ...header.subarray( 0, 4 )) === 'VP8X' && Boolean( header[8]! & 2 )

}
