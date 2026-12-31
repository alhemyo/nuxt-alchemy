import { findBlocks } from '../../src/runtime/server/utils/markdown'
import { it, vi, expect, describe } from 'vitest'
import { mergeTexts, readDocument, writeDocument, describeChanges } from '../../src/runtime/server/utils/text-changes'

import type { TextMark, BlockContent } from '../../src/runtime/types'

const PAGE = `We *bake* in a
small courtyard.

## How we work

The dough rests[^1].

* Noon
* Six

::callout
Keep me
::

<!-- a note -->

__Come__ by.

[^1]: Longer in winter.
`

const words     = ( text: string, ...marks: TextMark[] ): BlockContent => ({ type: 'text', text, ...marks.length && { marks } })
const paragraph = ( text: string ): BlockContent => ({ type: 'paragraph', content: text ? [ words( text ) ] : [] })
const read      = ( text: string ) => structuredClone( readDocument( findBlocks( text )))

/** Changes the parts of a text like an editor does, and writes it again. */

function edit( text: string, change: ( parts: BlockContent[] ) => void, isSimple = false ) {
  const doc = read( text )
  change( doc.content! )
  return writeDocument( doc, text, isSimple )
}

// Nothing was deleted

vi.mock( '../../src/runtime/server/utils/image-state', () => ({ keepImage: () => false, isMarkedDeleted: () => false, getDeletedImages: () => new Set() }))

describe( 'writing a whole text', () => {
  it( 'keeps signs that would stop the parser, or refuses them', () => {
    for ( const text of [ 'Hello {{ name', 'Hello {{', 'a }} b {{ c' ]) {
      try {
        const result = edit( 'Hello\n', parts => parts.splice( 0, 1, paragraph( text )))
        expect( findBlocks( result )[0]!.content ).toEqual( paragraph( text ))
      }
      catch ( error ) {
        expect( error ).toMatchObject({ statusCode: 422 })
      }
    }
  })
  it( 'stays quick with a long text, and refuses to make one endless', () => {
    const long  = Array.from({ length: 6000 }, ( _, index ) => `w${index}` ).join( '\n\n' )
    const start = performance.now()
    const after = edit( long, parts => parts.splice( 3000, 1, paragraph( 'new' )))
    expect( after ).toBe( long.replace( 'w3000', 'new' ))
    expect( performance.now() - start ).toBeLessThan( 5000 )
    expect(() => edit( long, parts => parts.push( paragraph( 'more' )))).toThrow( 'too long' )
    expect(() => edit( 'One\n', parts => parts.push( ...Array.from({ length: 1000 }, () => paragraph( 'x' ))))).toThrow( 'too long' )
  })
  it( 'changes nothing when nothing changed', () => {
    expect( writeDocument( read( PAGE ), PAGE )).toBe( PAGE )
    expect( writeDocument( read( '' ), '' )).toBe( '' )
  })
  it( 'writes only the paragraphs that changed', () => {
    expect( edit( PAGE, parts => { parts[5] = paragraph( 'Come by at seven.' ) })).toBe( PAGE.replace( '__Come__ by.', 'Come by at seven.' ))
  })
  it( 'adds, removes, splits and joins paragraphs', () => {
    expect( edit( 'A\n\nB\n\nC\n', parts => parts.splice( 1, 0, paragraph( 'one' ), paragraph( 'two' )))).toBe( 'A\n\none\n\ntwo\n\nB\n\nC\n' )
    expect( edit( 'A\n\nB\n\nC\n', parts => parts.splice( 1, 1 ))).toBe( 'A\n\nC\n' )
    expect( edit( 'One two three four\n\nB\n', parts => parts.splice( 0, 1, paragraph( 'One two' ), paragraph( 'three four' )))).toBe( 'One two\n\nthree four\n\nB\n' )
    expect( edit( 'One two\n\nthree four\n\nB\n', parts => parts.splice( 0, 2, paragraph( 'One two three four' )))).toBe( 'One two three four\n\nB\n' )
    expect( edit( 'A\n', parts => parts.unshift( paragraph( 'First' )))).toBe( 'First\n\nA\n' )
    expect( edit( 'A\n\nB\n', parts => parts.reverse())).toBe( 'B\n\nA\n' )
  })
  it( 'writes a new text, and empties one', () => {
    expect( edit( '', parts => parts.push( paragraph( 'New' ), paragraph( 'Text' )))).toBe( 'New\n\nText\n' )
    expect( edit( 'A\n\nB\n', parts => parts.splice( 0, 2, paragraph( '' )))).toBe( '' )
  })
  it( 'leaves out empty paragraphs and items', () => {
    const list = ( ...items: string[] ): BlockContent => ({ type: 'bullet_list', content: items.map( text => ({ type: 'list_item', content: [ paragraph( text ) ] })) })
    expect( edit( 'A\n', parts => parts.push( paragraph( '' ), paragraph( '  ' )))).toBe( 'A\n' )
    expect( edit( '- a\n', parts => { parts[0] = list( 'a', '', 'b' ) })).toBe( '- a\n- b\n' )
    expect( edit( 'A\n', parts => parts.push( list( '' )))).toBe( 'A\n' )
  })
  it( 'refuses a text that lost, copied or moved a part of a developer', () => {
    const refuse = ( change: Parameters<typeof edit>[1] ) => expect(() => edit( PAGE, change )).toThrow( 'only a developer' )
    refuse( parts => parts.splice( 4, 1 ))
    refuse( parts => parts.push( parts[4]! ))
    refuse( parts => parts.splice( 2, 1 ))
    refuse( parts => parts.unshift( ...parts.splice( 4, 1 )))
    refuse( parts => { parts[4] = { type: 'locked_block', attrs: { key: 'other' } } })
    expect( edit( PAGE, parts => parts.splice( 4, 0, paragraph( 'Before' )))).toBe( PAGE.replace( '::callout', 'Before\n\n::callout' ))
  })
  it( 'refuses what isn\'t allowed', () => {
    expect(() => edit( 'A\n', parts => parts.push({ type: 'html', content: [ words( 'x' ) ] }))).toThrow()
    expect(() => edit( 'A\n', parts => parts.push({ type: 'paragraph', content: [ words( 'x', { type: 'link', attrs: { href: 'javascript:alert(1)', title: null } }) ] }))).toThrow()
    for ( const input of [ null, 'x', {}, { type: 'doc', content: 'x' }, { type: 'doc', content: [ null ] }, { type: 'paragraph' } ])
      expect(() => writeDocument( input, 'A\n' )).toThrow()
  })
  it( 'has no new headings and quotes in a field, but keeps those of a developer', () => {
    const heading = { type: 'heading', attrs: { level: 2 }, content: [ words( 'x' ) ] } as BlockContent
    expect(() => edit( 'A', parts => parts.push( heading ), true )).toThrow( 'no headings' )
    expect( edit( '## A\n\nB', parts => { parts[1] = paragraph( 'C' ) }, true )).toBe( '## A\n\nC' )
  })
})

describe( 'images in a text', () => {
  const image = ( src: string ): BlockContent => ({ type: 'paragraph', content: [{ type: 'image', attrs: { src, alt: 'Loaf', title: null } }] })
  const doc   = ( ...content: BlockContent[] ): BlockContent => ({ type: 'doc', content })
  const words = ( text: string ): BlockContent => ({ type: 'paragraph', content: [{ type: 'text', text }] })
  it( 'come from the project or the gallery, unless they were there before', () => {
    expect( writeDocument( doc( words( 'One.' ), image( '/brand/logo.png' )), 'One.\n' )).toBe( 'One.\n\n![Loaf](/brand/logo.png)\n' )
    expect(() => writeDocument( doc( image( 'https://evil.example/pixel.png' )), 'One.\n' )).toThrow( 'gallery' )
    const before = '![Loaf](https://example.com/a.png)\n\nOne.\n'
    expect( writeDocument( doc( words( 'Two.' ), image( 'https://example.com/a.png' )), before )).toContain( '![Loaf](https://example.com/a.png)' )
  })
  it( 'are not for fields', () => {
    expect(() => writeDocument( doc( image( '/brand/logo.png' )), '', true )).toThrow( 'no images' )
  })
})

describe( 'combining two changes', () => {
  const base = 'Alpha one\n\nBeta two\n\nGamma three\n'
  it( 'keeps both when they are in different paragraphs', () => {
    expect( mergeTexts( base, base.replace( 'one', '1' ), base.replace( 'three', '3' ))).toEqual({ conflicts: [], text: 'Alpha 1\n\nBeta two\n\nGamma 3\n' })
    expect( mergeTexts( base, `${base}\nMine\n`, `Theirs\n\n${base}` ).text ).toBe( `Theirs\n\n${base}\nMine\n` )
    expect( mergeTexts( base, base.replace( 'Beta two\n\n', '' ), base.replace( 'one', '1' )).text ).toBe( 'Alpha 1\n\nGamma three\n' )
    expect( mergeTexts( base, base.replace( 'one', '1' ), base.replace( 'Beta two\n\n', '' )).text ).toBe( 'Alpha 1\n\nGamma three\n' )
  })
  it( 'has nothing to decide when both did the same', () => {
    const same = `${base.replace( 'one', '1' )}\nNew\n`
    expect( mergeTexts( base, same, same )).toEqual({ conflicts: [], text: same })
    expect( mergeTexts( base, `${same}\nMine\n`, same ).text ).toBe( `${same}\nMine\n` )
  })
  it( 'takes the preferred one when both changed a paragraph, and the rest from both', () => {
    const mine   = base.replace( 'one', 'mine' ).replace( 'three', '3' )
    const theirs = base.replace( 'one', 'theirs' ).replace( 'two', '2' )
    expect( mergeTexts( base, mine, theirs )).toEqual({ conflicts: [ { mine: 'Alpha mine', theirs: 'Alpha theirs' } ], text: 'Alpha mine\n\nBeta 2\n\nGamma 3\n' })
    expect( mergeTexts( base, mine, theirs, 'theirs' ).text ).toBe( 'Alpha theirs\n\nBeta 2\n\nGamma 3\n' )
  })
  it( 'asks when one removed what the other changed', () => {
    const removed = base.replace( 'Beta two\n\n', '' )
    const changed = base.replace( 'two', '2' )
    expect( mergeTexts( base, changed, removed )).toEqual({ conflicts: [ { mine: 'Beta 2', theirs: '' } ], text: changed })
    expect( mergeTexts( base, changed, removed, 'theirs' ).text ).toBe( removed )
    expect( mergeTexts( base, removed, changed )).toEqual({ conflicts: [ { mine: '', theirs: 'Beta 2' } ], text: removed })
    expect( mergeTexts( base, removed, changed, 'theirs' ).text ).toBe( changed )
  })
})

it( 'says in plain words what changed', () => {
  expect( describeChanges( PAGE, PAGE.replace( 'small', 'tiny' ).replace( '__Come__ by.', 'Come *by*.' ))).toEqual({ before: 'We bake in a small courtyard. … Come by.', after: 'We bake in a tiny courtyard. … Come by.' })
  expect( describeChanges( 'A\n', 'A\n\nB\n' )).toEqual({ before: '', after: 'B' })
  expect( describeChanges( 'A\n\nB\n', 'A\n' )).toEqual({ before: 'B', after: '' })
})
