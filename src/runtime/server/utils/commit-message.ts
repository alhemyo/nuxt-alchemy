/** Starts the title of every commit, so a list on GitHub tells content from code. Editors never see it. */

export const CONTENT_PREFIX = 'content: '

/**
 * Keeps a message to one line, without what GitHub or a build service would act on: `[skip ci]`, which stops a
 * deploy, `@name`, which notifies someone, and `fixes #12`, which closes an issue. It reads the same.
 */

export function cleanMessage( message: string ) {

  return message
    .replace( /[\p{Cc}\s]+/gu, ' ' )
    .replaceAll( '[', '(' )
    .replaceAll( ']', ')' )
    .replace( /(?<![\p{L}\p{N}])@(?=\w)|#(?=\d)/gu, sign => `${sign}\u2060` )
    .trim()

}

/** A name comes from outside. Signs in it could notify people, or tell a build service to skip the commit. */

export function cleanName( name: string ) {

  return name.replace( /[^\p{L}\p{M}\p{N} .'’-]/gu, '' ).trim() || 'an editor'

}
