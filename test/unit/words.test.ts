import { schema, findCue } from '../../src/runtime/editor/rich-text'
import { it, expect, describe } from 'vitest'
import { findWords, createPattern } from '../../src/runtime/server/utils/words'

import type { FieldDefinition } from '../../src/runtime/types'

const define = ( field: string, kind: string, fields?: object[] ) => ({ field, kind, fields }) as unknown as FieldDefinition

const definitions = [
  define( 'title', 'text' ),
  define( 'price', 'number' ),
  define( 'photo', 'image' ),
  define( 'button', 'link' ),
  define( 'about', 'markdown' ),
  define( 'team', 'list', [ define( 'name', 'text' ) ])
]

function find( words: string, document: object, text?: string, $alchemy = {}) {
  return findWords({ $alchemy: { id: 'a.yml', collection: 'a', ...$alchemy }, ...document } as never, words, { text, definitions })
}

const matches = ( words: string, text: string ) => text.match( createPattern( words ))?.[0]

describe( 'words', () => {
  it( 'are found whatever the capitals, spaces and quotes', () => {
    expect( matches( 'ЛЕБ', 'Добар леб' )).toBe( 'леб' )
    expect( matches( ' order  ahead', 'Order\n  ahead?' )).toBe( 'Order\n  ahead' )
    expect( matches( 'don\'t "stop"', 'Don’t „stop“' )).toBe( 'Don’t „stop“' )
    expect( matches( '7-8', 'From 7–8' )).toBe( '7–8' )
  })
  it( 'are only words, not a pattern', () => {
    expect( matches( '[a.b]*', 'x [a.b]* y' )).toBe( '[a.b]*' )
    expect( matches( 'a.b', 'acb' )).toBeUndefined()
    expect( matches( '(', 'no' )).toBeUndefined()
  })
})

describe( 'finding', () => {
  it( 'looks in texts, numbers and lists, and shows what is around', () => {
    const document = { title: 'Rye bread', price: 120, photo: '/bread.jpg', team: [{ id: 'x', name: 'Ana' }, { id: 'y', name: 'Bread Pitt' }] }
    expect( find( 'bread', document )).toEqual([
      { field: 'title', words: 'bread', after: '', before: 'Rye ' },
      { field: 'team.y.name', words: 'Bread', after: ' Pitt', before: '' }
    ])
    expect( find( '120', document )).toEqual([{ field: 'price', words: '120', after: '', before: '' }])
  })
  it( 'shortens a long text before the words, and starts with a whole one', () => {
    expect( find( 'oven', { title: 'Three ingredients, one slow night of rising, and an oven' })[0]!.before ).toBe( '… of rising, and an ' )
  })
  it( 'leaves out what comes from the main language or from the text', () => {
    expect( find( 'bread', { title: 'Bread' }, undefined, { missing: [ 'title' ] })).toEqual([])
    expect( find( 'bread', { title: 'Bread' }, undefined, { generated: [ 'title' ] })).toEqual([])
  })
  it( 'reads Markdown as people see it, and counts the same words before', () => {
    const text = 'Good **bre**ad.\n\n::callout\nOur bread\n::\n\n* One\n* Two bread, bread\n    * Three bread\n'
    expect( find( 'bread', {}, text )).toEqual([
      { field: 'body', index: 0, words: 'bread', after: '.', before: 'Good ' },
      { field: 'body', index: 1, words: 'bread', after: ', bread', before: 'Two ' },
      { field: 'body', index: 3, words: 'bread', after: '', before: 'Three ' }
    ])
    expect( find( 'bread', { about: 'Rye bread' })).toMatchObject([{ field: 'about' }])
  })
  it( 'looks in addresses only for something like an address', () => {
    const text = 'Call [us](tel:+38970) or [again](tel:+38970).'
    expect( find( 'news', { button: '/news' }, '[Read](/news)' )).toEqual([])
    expect( find( '/news', { button: '/news/oven' })).toEqual([{ field: 'button', words: '/news', after: '/oven', before: '', isLink: true }])
    expect( find( '+389', {}, text )).toEqual([{ field: 'body', words: '+389', after: '70', before: 'tel:', isLink: true, address: 'tel:+38970' }])
  })
})

it( 'opens the right one of the same words', () => {
  const doc = schema.node( 'doc', null, [ 'a bread, bread', 'more bread' ].map( text => schema.node( 'paragraph', null, [ schema.text( text ) ])))
  const at  = ( index?: number ) => findCue( doc, 'bread', index ).from
  expect([ at(), at( 1 ), at( 2 ) ]).toEqual([ 3, 10, 22 ])
  expect( at( 9 )).toBe( findCue( doc ).from )
})
