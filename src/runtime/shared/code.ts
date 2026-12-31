/** The kind of a block with code. The same name in the editor and on the server. */

export const CODE_BLOCK = 'code_block'

const NAME     = /\s*\[(.*)\]/
const LANGUAGE = /^[^\s{[|]*/

// What stands behind the three signs above a block of code, such as `ts [nuxt.config.ts] {1,3}`. Anything but the
// language and the name, such as which lines stand out, stays as the developer wrote it.

export function getLanguage( info: string ) {

  return info.match( LANGUAGE )![0]

}

export function getFileName( info: string ) {

  return info.match( NAME )?.[1] ?? ''

}

export function setLanguage( info: string, language: string ) {

  return info.replace( LANGUAGE, () => language.trim().replace( /[\s{[|`].*/s, '' )).trim()

}

/** @param name The file the code is from. An empty text removes it. */

export function setFileName( info: string, name: string ) {

  const cleaned = name.replace( /[\\`]/g, '' ).replace( /\s+/g, ' ' ).trim()
  const label   = cleaned && ` [${cleaned}]`

  return ( NAME.test( info ) ? info.replace( NAME, () => label ) : info.replace( /^\S*/, start => start + label )).trim()

}
