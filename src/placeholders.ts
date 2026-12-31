/** Words in capitals between square brackets, such as `[OPENING HOURS]`. */

const BRACKETS = /\[(?=[^\]]*\p{L}[^\]]*\p{L})[^[\]\p{Ll}\n]{2,80}\](?![([])/u

/**
 * Prepares how a site marks what is still to be filled in.
 *
 * @param setting Words as they are written, or patterns. They take the place of the brackets.
 */

export function describePlaceholders( setting: false | ( string | RegExp )[] = [ BRACKETS ]) {

  return ( setting || [] ).map( item => {

    if ( typeof item === 'string' && !item.trim())
      throw new Error( '[alchemy] A placeholder can\'t be empty. Use words such as "TODO", or `placeholders: false` for none.' )

    const { source, flags } = typeof item === 'string' ? createPattern( item.trim()) : item

    // All of them are looked for, from the start of a text

    return { source, flags: `${flags.replace( /[gy]/g, '' )}g` }

  })

}

/** Finds the words on their own: "TODO", but not "TODOS". */

function createPattern( words: string ) {

  const text = words.replace( /[\\^$.*+?()[\]{}|/-]/g, '\\$&' ).replace( /\s+/g, '\\s+' )

  const start = /^[\p{L}\p{N}]/u.test( words ) ? '(?<![\\p{L}\\p{N}])' : ''
  const end   = /[\p{L}\p{N}]$/u.test( words ) ? '(?![\\p{L}\\p{N}])' : ''

  return new RegExp( `${start}${text}${end}`, 'u' )

}
