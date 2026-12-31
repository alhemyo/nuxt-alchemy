import { findDocumentTasks } from '../../src/runtime/server/utils/tasks'
import { it, expect, describe } from 'vitest'

import type { FieldDefinition } from '../../src/runtime/types'

const define = ( field: string, kind: string, fields?: object[] ) => ({ field, kind, fields }) as unknown as FieldDefinition

const definitions = [
  define( 'title', 'text' ),
  define( 'phone', 'text' ),
  define( 'opened', 'date' ),
  define( 'photo', 'image' ),
  define( 'photoAlt', 'text' ),
  define( 'logo', 'image' ),
  define( 'about', 'markdown' ),
  define( 'button', 'link' ),
  define( 'team', 'list', [ define( 'name', 'text' ), define( 'photo', 'image' ), define( 'alt', 'text' ) ])
]

const checkLink = ( address: string ) => ({ '/old': 'deleted', '/secret': 'hidden' } as const )[address as '/old']

function find( document: object, options: { text?: string, original?: string } = {}) {
  return findDocumentTasks({ $alchemy: { id: 'a.yml', collection: 'a' }, ...document } as never, { checkLink, definitions, ...options })
}

const findQuotes = ( text: string ) => find({ title: text }).map( task => task.quote )

describe( 'placeholders', () => {
  it( 'are words in capitals between square brackets, in any alphabet', () => {
    expect( findQuotes( 'Call [PHONE NUMBER] before [ПРОВИЗИЈА %], or [PHONE NUMBER]' )).toEqual([ '[PHONE NUMBER]', '[ПРОВИЗИЈА %]' ])
  })
  it( 'are nothing else in brackets', () => {
    expect( findQuotes( '[1] [2026] [sic] [A] [Read more] [X](/link) [REF][1] [NEW\nLINE]' )).toEqual([])
  })
  it( 'are found in Markdown, but not in code or comments', () => {
    const text = 'Open \\[HOURS\\] on **[DAY]**\n\n`[CODE]`\n\n```\n[BLOCK]\n```\n\n<!-- [NOTE] -->\n\n[REFERENCE]: https://example.com\n'
    expect( find({}, { text })).toEqual([ '[HOURS]', '[DAY]' ].map( cue => ({ cue, kind: 'fill', quote: cue, fields: [ 'body' ] })))
  })
})

describe( 'empty fields', () => {
  const need   = ( field: string, kind: string, canRemove = false ) => ({ kind, field, canRemove, label: field })
  const fields = [ need( 'title', 'text' ), need( 'date', 'date' ), need( 'isOpen', 'switch' ), need( 'note', 'text', true ), need( 'photo', 'image', true ), need( 'photoAlt', 'text' ), { ...need( 'team', 'list' ), fields: [ need( 'name', 'text' ) ] } ] as FieldDefinition[]
  const look   = ( document: object, $alchemy = {}) => findDocumentTasks({ $alchemy: { id: 'a', collection: 'a', ...$alchemy }, ...document } as never, { checkLink, definitions: fields })
  it( 'are listed when the schema asks for them, in lists too', () => {
    expect( look({ title: ' ', team: [{ id: 'x', name: '' }, { id: 'y', name: 'Ana' }] })).toEqual([ 'title', 'date', 'team.x.name' ].map( field => ({ kind: 'fill', quote: field.replace( 'team.x.', '' ), fields: [ field ] })))
    expect( look({ title: 'Oven', date: '2026-01-01' })).toEqual([])
  })
  it( 'wait for the main language', () => {
    expect( look({ title: '', date: '2026-01-01' }, { original: { title: '' } })).toEqual([])
    expect( look({ title: '', date: '2026-01-01' }, { original: { title: 'Oven' } })).toHaveLength( 1 )
  })
})

describe( 'pictures', () => {
  it( 'need a description where there is a field for it', () => {
    expect( find({ photo: '/a.jpg', logo: '/logo.svg', team: [{ id: 'x', photo: '/x.jpg' }, { id: 'y', photo: '/y.jpg', alt: 'Ana' }] })).toEqual([
      { kind: 'describe', image: '/a.jpg', fields: [ 'photoAlt' ] },
      { kind: 'describe', image: '/x.jpg', fields: [ 'team.x.alt' ] }
    ])
    expect( find({ photo: '/a.jpg', photoAlt: 'An oven' })).toEqual([])
  })
  it( 'need one in a text too', () => {
    expect( find({}, { text: '![](/a.jpg) ![Oven](/b.jpg)' })).toEqual([{ cue: '/a.jpg', kind: 'describe', image: '/a.jpg', fields: [ 'body' ] }])
  })
})

it( 'finds links to pages that are gone, in fields and in texts', () => {
  expect( find({ button: '/old', about: 'See [our **prices**](/secret "x") and [this](/fine).' })).toEqual([
    { cue: '/secret', kind: 'link', state: 'hidden', quote: 'our prices', fields: [ 'about' ] },
    { cue: '/old', kind: 'link', state: 'deleted', quote: '/old', fields: [ 'button' ] }
  ])
})

describe( 'translations', () => {
  const translate = ( missing: string[], original: object, options = {}) => find({ title: 'Oven', $alchemy: { id: 'a', collection: 'a_mk', missing, original }, ...original }, options )
  it( 'are one task, for words only', () => {
    expect( translate([ 'title', 'opened', 'about' ], { title: 'Oven', opened: '2026-01-01', about: '**Hot** bread' })).toEqual([
      { kind: 'translate', quote: 'Oven', fields: [ 'title', 'about' ] }
    ])
  })
  it( 'include the text of a page', () => {
    expect( translate([], {}, { original: '# Hello\n\n[Come](/fine) in' })).toEqual([{ kind: 'translate', quote: 'Hello Come in', fields: [ 'body' ] }])
  })
  it( 'wait for a placeholder, and leave what comes from the main language to it', () => {
    expect( translate([ 'phone', 'button', 'photo' ], { phone: '[PHONE]', button: '/old', photo: '/a.jpg' })).toEqual([])
  })
})
