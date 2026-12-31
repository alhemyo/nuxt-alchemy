import { getStore } from './store'

/**
 * Holds what happened to a published image, or another upload, as a whole, next to the drafts and published values of the content.
 * The name of the image takes the place of the document.
 *
 * No collection and no field of a schema can be called this.
 */

export const IMAGES      = '$images'
export const IMAGE_FIELD = '$image'

/** Tells whether an editor deleted an image, but that isn't published yet. */

export function isMarkedDeleted( name: string ) {

  return getStore().drafts.find({ id: name, field: IMAGE_FIELD, collection: IMAGES }) !== undefined

}

/** Takes back a deletion that isn't published. */

export function keepImage( name: string ) {

  return getStore().drafts.remove({ id: name, collection: IMAGES }) > 0

}

/**
 * Lists deleted images that the running build still has.
 *
 * @param withDrafts Whether to add those that aren't published yet
 */

export function getDeletedImages( withDrafts: boolean ) {

  const { drafts, published } = getStore()

  const deleted = [ ...published.list({ collection: IMAGES }), ...withDrafts ? drafts.list({ collection: IMAGES }) : [] ]

  return new Set( deleted.map( item => item.id ))

}

/** Tells whether a draft shows an image, or something that was published since the last build and has no draft. */

export function isImageNamed( name: string ) {

  const { drafts, published } = getStore()

  return drafts.list({ containing: name }).length > 0 || published.list({ containing: name }).some( value => !drafts.find( value ))

}
