import sharp from 'sharp'

/** Makes a plain picture. Another color makes another file. */

export function createPicture( color = '#a8632a', width = 60, height = 40 ) {
  return sharp({ create: { width, height, channels: 3, background: color } })
}

/** Makes a photo like a phone does: on its side, with the place where it was taken. */

export function createPhoto() {
  return createPicture( '#225588', 3000, 1500 )
    .withExif({ IFD0: { Make: 'SecretPhone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '41/1 59/1 0/1' } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer()
}
