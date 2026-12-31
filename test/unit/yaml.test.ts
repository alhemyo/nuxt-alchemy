import { parse } from 'yaml'
import { it, expect, describe } from 'vitest'
import { getField } from '../../src/runtime/shared/fields'
import { readYaml, writeYamlList, writeYamlField as writeField } from '../../src/runtime/server/utils/yaml'

function readYamlField( source: string, field: string ) {
  return getField( readYaml( source ), field )
}

function writeYamlField( source: string, field: string, value: string | number | boolean | null | undefined ) {
  return writeField( source, field.split( '.' ).map( key => /^\d+$/.test( key ) ? Number( key ) : key ), value )
}

const SOURCE = `# Homepage
hero:
    title: Old title # keep me
    lead: 'Quoted: lead'
    body: |
      First line
      Second line

inline: { a: one, b: two }
count: 3
`

describe( 'writeYamlField', () => {
  it( 'changes only the value', () => {
    expect( writeYamlField( SOURCE, 'hero.title', 'New title' )).toBe( SOURCE.replace( 'Old title', 'New title' ))
  })
  it.each([
    'yes: no', '# not a comment', 'true', '123', '- item', '', 'a "quoted" \\ word', '\'single\'', '{ a: 1 }', '*alias', 'Свеж леб', 'a, b } c', 'x'.repeat( 300 ) + ' y'
  ])( 'stores %j as the same text everywhere', value => {
    for ( const field of [ 'hero.title', 'hero.lead', 'hero.body', 'inline.a' ]) {
      const result = writeYamlField( SOURCE, field, value )!
      expect( readYamlField( result, field )).toBe( value )
      expect( parse( result ).inline.b ).toBe( 'two' )
      expect( parse( result ).count ).toBe( 3 )
      expect( result ).toContain( '# Homepage' )
      expect( result ).toContain( '# keep me' )
    }
  })
  it( 'refuses a change that would also alter an alias', () => {
    expect( writeYamlField( 'a: &name Bread\nb: *name\n', 'a', 'Cake' )).toBeUndefined()
  })
  it( 'keeps numbers, switches and dates readable as such', () => {
    const source = 'seats: 12 # free\nisOpen: true\nday: 2027-03-01\n'
    expect( writeYamlField( source, 'seats', 0 )).toBe( source.replace( '12', '0' ))
    expect( writeYamlField( source, 'seats', 1.5 )).toBe( source.replace( '12', '1.5' ))
    expect( writeYamlField( source, 'isOpen', false )).toBe( source.replace( 'true', 'false' ))
    expect( writeYamlField( source, 'day', '2027-04-02' )).toBe( source.replace( '2027-03-01', '2027-04-02' ))
    expect( readYamlField( source, 'seats' )).toBe( 12 )
    expect( readYamlField( source, 'isOpen' )).toBe( true )
    expect( readYamlField( source, 'day' )).toBe( '2027-03-01' )
  })
  it( 'keeps the line breaks of long text', () => {
    const result = writeYamlField( SOURCE, 'hero.lead', 'One\n\nTwo: three' )!
    expect( readYamlField( result, 'hero.lead' )).toBe( 'One\n\nTwo: three' )
    expect( result ).toContain( '# keep me' )
  })
  it( 'finds nothing for missing fields', () => {
    for ( const field of [ 'hero.nope', '__proto__', 'hero.title.length' ])
      expect( readYamlField( SOURCE, field )).toBeUndefined()
  })
})

describe( 'missing fields', () => {
  it.each([
    [ 'after the last line', 'a: 1\n', 'b', 'a: 1\nb: New\n' ],
    [ 'without a final line break', 'a: 1', 'b', 'a: 1\nb: New\n' ],
    [ 'at the end of their group', 'hero:\n  a: 1 # one\n\n# next\nvisit:\n  c: 3\n', 'hero.b', 'hero:\n  a: 1 # one\n  b: New\n\n# next\nvisit:\n  c: 3\n' ],
    [ 'with the indentation in use', 'hero:\n    a: 1\n', 'hero.b', 'hero:\n    a: 1\n    b: New\n' ],
    [ 'after a deeper group', 'hero:\n  x:\n    y: 1\nend: 2\n', 'hero.b', 'hero:\n  x:\n    y: 1\n  b: New\nend: 2\n' ],
    [ 'after a long text', 'a: |\n  One\n  Two\n', 'b', 'a: |\n  One\n  Two\nb: New\n' ],
    [ 'after a list', 'a:\n  - 1\n  - 2\n', 'b', 'a:\n  - 1\n  - 2\nb: New\n' ],
    [ 'together with their groups', 'a: 1\n', 'hero.text.b', 'a: 1\nhero:\n  text:\n    b: New\n' ],
    [ 'in a group without fields', 'hero:\nend: 2\n', 'hero.b', 'hero:\n  b: New\nend: 2\n' ],
    [ 'in place of nothing', 'a: # later\nc: 3\n', 'a', 'a: New # later\nc: 3\n' ],
    [ 'in place of null', 'a: ~\n', 'a', 'a: New\n' ],
    [ 'in an empty file', '', 'a', 'a: New\n' ],
    [ 'in a file with only a comment', '# Settings\n', 'a', '# Settings\na: New\n' ],
    [ 'with Windows line breaks', 'a: 1\r\nc: 3\r\n', 'b', 'a: 1\r\nc: 3\r\nb: New\r\n' ]
  ])( 'are added %s', ( _, source, field, result ) => {
    expect( writeYamlField( source, field, 'New' )).toBe( result )
  })
  it( 'are refused where something else would change', () => {
    expect( writeYamlField( 'a: &x\n  b: 1\nc: *x\n', 'a.d', 'New' )).toBeUndefined()
    expect( writeYamlField( 'a: &x\n  b: 1\nc: *x\n', 'a.b', 2 )).toBeUndefined()
    expect( writeYamlField( 'a: &x\n  b: 1\nc: *x\n', 'c.b', 2 )).toBeUndefined()
    expect( writeYamlField( 'a: text\n', 'a.b', 'New' )).toBeUndefined()
    expect( writeYamlField( 'hero: { a: 1 }\n', 'hero.b', 'New' )).toBeUndefined()
  })
})

describe( 'removed fields', () => {
  it.each([
    [ 'with their line', 'a: 1\nb: 2 # two\nc: 3\n', 'b', 'a: 1\nc: 3\n' ],
    [ 'with every line of a long text', 'a: |\n  One\n\n  Two\nb: 2\n', 'a', 'b: 2\n' ],
    [ 'from the end of a file', 'a: 1\nb: 2', 'b', 'a: 1\n' ],
    [ 'from a group, which stays', 'hero: # top\n  a: 1\nb: 2\n', 'hero.a', 'hero: {} # top\nb: 2\n' ],
    [ 'as the last of the file', '# Settings\na: 1\n', 'a', '# Settings\n' ],
    [ 'from an item', 'l:\n  - a: 1\n    b: 2\n  - a: 3\n', 'l.0.b', 'l:\n  - a: 1\n  - a: 3\n' ],
    [ 'from behind a dash', 'l:\n  - a: 1\n    b: 2\n', 'l.0.a', 'l:\n  - b: 2\n' ],
    [ 'when already gone', 'a: 1\n', 'b', 'a: 1\n' ]
  ])( 'go %s', ( _, source, field, result ) => {
    expect( writeYamlField( source, field, undefined )).toBe( result )
  })
  it( 'can be added again', () => {
    expect( writeYamlField( 'hero: {} # top\nb: 2\n', 'hero.a', 1 )).toBe( 'hero: # top\n  a: 1\nb: 2\n' )
  })
  it( 'can stay as null', () => {
    expect( writeYamlField( 'a: 1 # one\n', 'a', null )).toBe( 'a: null # one\n' )
    expect( writeYamlField( 'a: null # one\n', 'a', 2 )).toBe( 'a: 2 # one\n' )
  })
  it( 'are refused where something else would change', () => {
    expect( writeYamlField( 'a: &x 1\nb: *x\n', 'a', undefined )).toBeUndefined()
    expect( writeYamlField( 'hero: { a: 1, b: 2 }\n', 'hero.a', undefined )).toBeUndefined()
  })
})

describe( 'lists', () => {
  const FAQ = `faq: # questions
  # first
  - id: q1
    question: One? # why
    answer: |
      Long

      text

  # second
  - id: q2
    question: 'Two?'
    answer: Yes

  - id: q3
    question: Three?
    answer: No
# end
last: 1
`
  const one   = '  # first\n  - id: q1\n    question: One? # why\n    answer: |\n      Long\n\n      text\n'
  const two   = '  # second\n  - id: q2\n    question: \'Two?\'\n    answer: Yes\n'
  const three = '  - id: q3\n    question: Three?\n    answer: No\n'
  const wrap  = ( ...items: string[] ) => `faq: # questions\n${items.join( '\n' )}# end\nlast: 1\n`
  it( 'move items with their comments and exact text', () => {
    expect( FAQ ).toBe( wrap( one, two, three ))
    expect( writeYamlList( FAQ, [ 'faq' ], [{ from: 2 }, { from: 0 }, { from: 1 }])).toBe( wrap( three, one, two ))
  })
  it( 'remove items', () => {
    expect( writeYamlList( FAQ, [ 'faq' ], [{ from: 0 }, { from: 2 }])).toBe( wrap( one, three ))
    expect( writeYamlList( FAQ, [ 'faq' ], [])).toBe( 'faq: [] # questions\n# end\nlast: 1\n' )
  })
  it( 'add items', () => {
    const value = { id: 'q4', question: 'Four: really?', answer: 'A\nB' }
    const added = '  - id: q4\n    question: "Four: really?"\n    answer: |-\n      A\n      B\n'
    expect( writeYamlList( FAQ, [ 'faq' ], [{ from: 0 }, { from: 1 }, { from: 2 }, { value }])).toBe( wrap( one, two, three, added ))
  })
  it.each([
    [ 'missing', 'a: 1\n', 'a: 1\nl:\n  - id: x\n    t: New\n' ],
    [ 'empty', 'l: [] # none\na: 1\n', 'l: # none\n  - id: x\n    t: New\na: 1\n' ],
    [ 'without a value', 'l:\na: 1\n', 'l:\n  - id: x\n    t: New\na: 1\n' ],
    [ 'null', 'l: null\n', undefined ]
  ])( 'start when they are %s', ( _, source, result ) => {
    expect( writeYamlList( source, [ 'l' ], [{ value: { id: 'x', t: 'New' } }])).toBe( result ?? 'l:\n  - id: x\n    t: New\n' )
  })
  it( 'start inside a missing group', () => {
    expect( writeYamlList( 'a: 1\n', [ 'hero', 'l' ], [{ value: 'New' }])).toBe( 'a: 1\nhero:\n  l:\n    - New\n' )
  })
  it( 'keep the style of single values', () => {
    expect( writeYamlList( 'l:\n- a # one\n- "b"\n', [ 'l' ], [{ from: 1 }, { from: 0 }, { value: 'c: d' }])).toBe( 'l:\n- "b"\n- a # one\n- "c: d"\n' )
    expect( writeYamlList( 'l: [ a, "b" ] # tags\n', [ 'l' ], [{ from: 1 }, { from: 0 }, { value: 'c' }])).toBe( 'l: [ "b", a, c ] # tags\n' )
    expect( writeYamlList( 'l: [a]\n', [ 'l' ], [{ from: 0 }, { value: 'b, c' }])).toBe( 'l: [a, "b, c"]\n' )
    expect( writeYamlList( 'l: [ a ]\n', [ 'l' ], [])).toBe( 'l: []\n' )
  })
  it( 'keep Windows line breaks', () => {
    expect( writeYamlList( 'l:\r\n  - a\r\n  - b\r\n', [ 'l' ], [{ from: 1 }, { from: 0 }, { value: 'c' }])).toBe( 'l:\r\n  - b\r\n  - a\r\n  - c\r\n' )
  })
  it( 'change one field of one item', () => {
    expect( writeYamlField( FAQ, 'faq.1.question', 'New' )).toBe( FAQ.replace( '\'Two?\'', 'New' ))
    expect( writeYamlField( FAQ, 'faq.1.note', 'New' )).toBe( FAQ.replace( 'answer: Yes\n', 'answer: Yes\n    note: New\n' ))
    expect( writeYamlField( 'l: [ a, b ]\n', 'l.1', 'c' )).toBe( 'l: [ a, c ]\n' )
  })
  it( 'are refused when an item is used elsewhere and would break', () => {
    expect( writeYamlList( 'l:\n  - &x a\n  - b\nc: *x\n', [ 'l' ], [{ from: 1 }])).toBeUndefined()
  })
})

it( 'writes a long text over several lines, wherever it goes', () => {
  const list = 'faq:\n  - q: One\n    a: Yes\n    b: 1\n'
  expect( writeYamlField( list, 'faq.0.a', 'A\n\n- B' )).toBe( 'faq:\n  - q: One\n    a: |-\n      A\n\n      - B\n    b: 1\n' )
  expect( writeYamlField( 'a: |-\n  Old\n  text\nb: 1\n', 'a', 'New\ntext' )).toBe( 'a: |-\n  New\n  text\nb: 1\n' )
  expect( writeYamlField( 'a: 1\n', 'b', 'New\ntext' )).toBe( 'a: 1\nb: |-\n  New\n  text\n' )
  // Where that would change something else, it stays on one line
  expect( writeYamlField( 'a: x # why\n', 'a', 'New\ntext' )).toBe( 'a: "New\\ntext" # why\n' )
  expect( writeYamlField( 'a: { b: x }\n', 'a.b', 'New\ntext' )).toBe( 'a: { b: "New\\ntext" }\n' )
})

it( 'never writes a value that reads as a reference to something missing', () => {
  expect( readYaml( 'a: *missing\n' )).toBeUndefined()
  expect( readYaml( 'a:\n  <<: *missing\n' )).toBeUndefined()
  for ( const value of [ 'x\n<<: *a', '<<: *a\nx', '*a' ]) {
    const result = writeField( 'text: old # note\nother: 1\n', [ 'text' ], value )
    expect( result && readYaml( result )).toEqual({ text: value, other: 1 })
  }
})
