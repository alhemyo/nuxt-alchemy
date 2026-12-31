const MAX_LENGTH = 80

/** Cyrillic letters as people write them in Latin ones, for the languages that use them. */

const LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', ѓ: 'gj', ґ: 'g', д: 'd', ђ: 'dj', е: 'e', ё: 'yo', є: 'ye', ж: 'zh', з: 'z', ѕ: 'dz', и: 'i', і: 'i', ї: 'yi', й: 'y',
  ј: 'j', к: 'k', ќ: 'kj', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'c', у: 'u', ў: 'u', ф: 'f', х: 'h',
  ц: 'c', ч: 'ch', џ: 'dj', ш: 'sh', щ: 'sht', ъ: 'a', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ı: 'i'
}

/**
 * Makes the last part of a page's address from its title: `Нов леб` becomes `nov-leb`.
 *
 * @returns nothing for a title in letters it doesn't know
 */

export function suggestSlug( title: string ) {

  const letters = [ ...title.normalize( 'NFC' ).toLowerCase() ].map( letter => LATIN[letter] ?? letter ).join( '' )

  // Takes the marks off letters such as `ë`, and the apostrophe out of `don't`

  const words = letters.normalize( 'NFD' ).replace( /[\p{M}'’]/gu, '' ).match( /[a-z0-9]+/g ) ?? []

  // Whole words only, unless the first one is too long already

  return words.reduce(( slug, word ) => {
    const longer = slug ? `${slug}-${word}` : word.slice( 0, MAX_LENGTH )
    return longer.length > MAX_LENGTH ? slug : longer
  }, '' )

}

/** Tells whether an address can be used. Nuxt Content takes `index` for the page of the whole folder. */

export function isSlug( slug: string ) {

  return slug.length <= MAX_LENGTH && slug !== 'index' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test( slug )

}
