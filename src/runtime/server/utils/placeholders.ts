/// <reference path="../../virtual.d.ts" />

import { placeholders } from '#alchemy/placeholders'

const patterns = placeholders.map(({ source, flags }) => new RegExp( source, flags ))

/** Finds what stands for something nobody knew when the page was made, each once. */

export function findPlaceholders( text: string ) {

  return [ ...new Set( patterns.flatMap( pattern => text.match( pattern ) ?? [] )) ].filter( words => words.trim())

}

/** Tells whether a text is nothing but a placeholder. */

export function isPlaceholder( value: unknown ) {

  return typeof value === 'string' && value.trim() !== '' && patterns.reduce(( text, pattern ) => text.replace( pattern, '' ), value ).trim() === ''

}
