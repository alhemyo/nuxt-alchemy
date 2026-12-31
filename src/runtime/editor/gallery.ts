import { getLabel } from './values'
import { describeImage } from './images'

import type { ImageUse, GalleryImage } from '../types'

/** More pages than this are only counted. */

const MAX_PAGES = 3

/** Names a picture by its description, as an upload has no name of its own. */

export function nameImage({ path, uses = [] }: GalleryImage ) {

  return uses.find( use => use.description )?.description ?? describeImage( path )

}

/** Says where a picture is, such as "On Home and News". */

export function describeUses({ uses = [] }: GalleryImage ) {

  const pages = getPages( uses )
  const shown = pages.length > MAX_PAGES ? [ ...pages.slice( 0, MAX_PAGES - 1 ), `${pages.length - MAX_PAGES + 1} more` ] : pages

  return shown.length ? `On ${new Intl.ListFormat( 'en' ).format( shown )}` : 'Not used in the content'

}

/** Finds pictures by their description, the pages they are on, or the name of their file. */

export function searchImages( images: GalleryImage[], words: string ) {

  const wanted = words.toLowerCase().split( /\s+/ ).filter( Boolean )

  return images.filter( image => {

    const uses = image.uses ?? []
    const text = [ describeImage( image.path ), ...getPages( uses ), ...uses.map( use => use.description ) ].join( ' ' ).toLowerCase()

    return wanted.every( word => text.includes( word ))

  })

}

/** Each page once, also when several of its languages show the picture. */

function getPages( uses: ImageUse[] ) {

  return [ ...new Set( uses.map( use => use.isShared ? 'Whole site' : use.title || getLabel( use.name ))) ]

}
