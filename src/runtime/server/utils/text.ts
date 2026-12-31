// Control characters are invisible, break files and are never typed on purpose

// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g

/**
 * Cleans single-line text before it is validated and stored.
 *
 * HTML is kept as typed: Vue escapes text when it renders, so `<b>` shows up as those characters.
 */

export function cleanText( value: string ) {

  return removeInvisible( value ).replace( /\s+/g, ' ' ).trim()

}

/** Cleans long text, which may have line breaks and one empty line between paragraphs. */

export function cleanLongText( value: string ) {

  return removeInvisible( value )
    .replace( /\r\n?/g, '\n' )
    .replace( /[^\S\n]+/g, ' ' )
    .replace( / ?\n ?/g, '\n' )
    .replace( /\n{3,}/g, '\n\n' )
    .trim()

}

function removeInvisible( value: string ) {

  return value.normalize( 'NFC' ).replace( CONTROL_CHARACTERS, '' )

}
