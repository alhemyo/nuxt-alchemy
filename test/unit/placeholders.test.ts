import { it, expect, describe } from 'vitest'
import { describePlaceholders } from '../../src/placeholders'

const find = ( text: string, setting?: Parameters<typeof describePlaceholders>[0] ) => describePlaceholders( setting ).flatMap(({ source, flags }) => text.match( new RegExp( source, flags )) ?? [])

describe( 'the setting for placeholders', () => {
  it( 'is words in brackets without it, and nothing when it is off', () => {
    expect( find( 'Call [PHONE] or TODO' )).toEqual([ '[PHONE]' ])
    expect( find( 'Call [PHONE] or TODO', false )).toEqual([])
  })
  it( 'finds words as they are written, on their own', () => {
    expect( find( 'TODO: a TODOS, todo, (TODO) Lorem\nipsum [PHONE] C++ што ЦЕНА.', [ 'TODO', 'Lorem ipsum', 'C++', 'ЦЕНА' ])).toEqual([ 'TODO', 'TODO', 'Lorem\nipsum', 'C++', 'ЦЕНА' ])
  })
  it( 'takes patterns, and finds them all', () => {
    expect( find( 'From ??? to ???, XX', [ /\?{3}/y, /xx/i ])).toEqual([ '???', '???', 'XX' ])
  })
  it( 'refuses empty words', () => {
    expect(() => describePlaceholders([ ' ' ])).toThrow( 'can\'t be empty' )
  })
})
