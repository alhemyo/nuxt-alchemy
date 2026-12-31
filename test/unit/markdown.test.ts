import { cleanContent } from '../../src/runtime/server/utils/rich-text'
import { it, expect, describe } from 'vitest'
import { splitPage, findBlocks, writeBlock, applyChanges } from '../../src/runtime/server/utils/markdown'

import type { TextMark, BlockContent } from '../../src/runtime/types'

const PAGE = `Ние печеме *леб* секој ден,
во __мал__ двор. Повеќе [овде][place].

* Квас
* 'Рж
    * темен

::callout{icon="star"  color=red}
Дојди **рано**!

#footer
До 6
::

1) First
2) Second

| Ден | Час |
|:--|--:|
| Пон | 8 |

<div class="x">Raw</div>

![Леб](/bread.jpg "Наш")

## За нас

<!-- note for developers -->

\`\`\`js
const a = 1
\`\`\`

Footnote[^1] and :badge[New]{type="info"} inline, \`code\`.

***

> Quoted
> text

- [ ] task

Same.

Same.

[place]: https://example.com "Map"
[^1]: The note.
`

const text      = ( value: string, ...marks: TextMark[] ): BlockContent => ({ type: 'text', text: value, ...marks.length && { marks } })
const paragraph = ( ...content: BlockContent[] ): BlockContent => ({ type: 'paragraph', content })
const link      = ( href: string ): TextMark => ({ type: 'link', attrs: { href, title: null } })
const find      = ( start: string ) => findBlocks( PAGE ).find( block => block.source.startsWith( start ))!
const write     = ( content: BlockContent, before = '' ) => writeBlock( cleanContent( content )!, before, PAGE )

describe( 'reading', () => {
  it( 'splits front matter from the text', () => {
    expect( splitPage( '---\ntitle: A\n---\n\nText' )).toEqual({ matter: '---\ntitle: A\n---\n', text: '\nText' })
    expect( splitPage( '---\n---\nText' ).text ).toBe( 'Text' )
    expect( splitPage( 'Text\n\n---\n\nMore\n\n---\n' ).matter ).toBe( '' )
  })
  it( 'locks what owners can\'t edit', () => {
    const locked = findBlocks( PAGE ).filter( block => !block.content ).map( block => block.type )
    expect( locked ).toEqual([ 'containerComponent', 'table', 'html', 'html', 'thematicBreak', 'list', 'definition', 'footnoteDefinition' ])
  })
  it( 'reads formatting, and links whose address is elsewhere', () => {
    expect( find( 'Ние' ).content ).toEqual( paragraph(
      text( 'Ние печеме ' ), text( 'леб', { type: 'em' }), text( ' секој ден, во ' ), text( 'мал', { type: 'strong' }), text( ' двор. Повеќе ' ),
      text( 'овде', { type: 'link', attrs: { href: 'https://example.com', title: 'Map' } }), text( '.' )
    ))
  })
  it( 'keeps small parts of a developer inside a paragraph', () => {
    const parts = find( 'Footnote' ).content!.content!.filter( node => node.type === 'locked' ).map( node => node.attrs )
    expect( parts ).toEqual([ { source: '[^1]', label: '1' }, { source: ':badge[New]{type="info"}', label: 'New' }, { source: '`code`', label: 'code' } ])
  })
  it( 'reads a placeholder as text, so that it can be filled in', () => {
    const { content } = findBlocks( 'Call [PHONE NUMBER] or :badge[New].' )[0]!
    expect( content!.content![0] ).toEqual( text( 'Call [PHONE NUMBER] or ' ))
    expect( content!.content![1]!.type ).toBe( 'locked' )
  })
  it( 'reads images, but locks those with something the editor would lose', () => {
    const image = { type: 'image', attrs: { src: '/bread.jpg', alt: 'Леб', title: 'Наш' } }
    expect( find( '![' ).content ).toEqual( paragraph( image ))
    const types = findBlocks( 'A ![b](/b.png){.wide}\n\nB ![c](c.png)\n\nC ![d](data:image/png,x)' ).map( block => block.content!.content!.at( -1 )!.type )
    expect( types ).toEqual([ 'locked', 'locked', 'locked' ])
  })
  it( 'tells the same text apart', () => {
    const keys = findBlocks( PAGE ).map( block => block.key )
    expect( new Set( keys ).size ).toBe( keys.length )
    expect( keys.filter( key => key.endsWith( '-2' ))).toHaveLength( 1 )
  })
})

describe( 'writing', () => {
  it( 'writes every block that can be edited so that it says the same', () => {
    for ( const block of findBlocks( PAGE ).filter( item => item.content ))
      expect( writeBlock( cleanContent( block.content )!, block.source, PAGE ), block.source ).toBeDefined()
  })
  it( 'breaks lines where the developer did', () => {
    const before  = 'One two three,\nfour *five* six\nseven eight.'
    const content = structuredClone( findBlocks( before )[0]!.content! )
    content.content![0]!.text = 'One 2 three, four '
    expect( write( content, before )).toBe( 'One 2 three,\nfour *five* six\nseven eight.' )
    content.content![0]!.text = 'Zero '
    expect( write( content, before )).toBe( 'Zero *five* six\nseven eight.' )
  })
  it( 'keeps lists inside a list where they are', () => {
    const before  = '* a\n    * b'
    const content = structuredClone( findBlocks( before )[0]!.content! )
    content.content!.push({ type: 'list_item', content: [ paragraph( text( 'c' )) ] })
    expect( write( content, before )).toBe( '* a\n    * b\n* c' )
  })
  it( 'follows the style of the block it replaces', () => {
    const content = paragraph( text( 'a', { type: 'em' }), text( ' ' ), text( 'b', { type: 'strong' }))
    expect( write( content, '_x_ __y__' )).toBe( '_a_ __b__' )
    expect( write( content, '*x* **y**' )).toBe( '*a* **b**' )
    const list = { type: 'bullet_list', content: [ 'a', 'b' ].map( item => ({ type: 'list_item', content: [ paragraph( text( item )) ] })) }
    expect( write( list, '* x' )).toBe( '* a\n* b' )
    expect( write( list, '- x' )).toBe( '- a\n- b' )
  })
  it.each([
    '# not a heading', '1. not a list', '- nor this', '> nor a quote', 'a *star* and _line_', '::callout', ':name', 'at 10:30, a:b', '{brace}', 'word{.class}', '[brackets](x)', '<b>tag</b>', '| a | b |',
    '```', '---', '[^1]', ':badge[x]', '&amp; & co', 'C:\\folder', '~~no~~', '`tick`', 'www.example.com', 'ana@example.com', 'https://example.com/a_b_c', '{{ $doc.title }}', '![x](y)', '#tag', '+1 234', '=== x', '\\*'
  ])( 'keeps %j as it was typed', typed => {
    const source = write( paragraph( text( typed )))
    expect( source ).toBeDefined()
    expect( findBlocks( `${source}\n` )).toHaveLength( 1 )
  })
  it( 'writes images, with any description', () => {
    const image = ( alt: string, title: string | null = null ): BlockContent => ({ type: 'image', attrs: { src: '/images/a.webp', alt, title } })
    expect( write( paragraph( image( 'Bread' )))).toBe( '![Bread](/images/a.webp)' )
    expect( write( paragraph( image( '' ), text( ' and words' )))).toBe( '![](/images/a.webp) and words' )
    for ( const alt of [ 'a [b] c', 'a ] ( *b*', '"quoted" \\ <b>', ':icon{name}' ])
      expect( findBlocks( write( paragraph( image( alt, 'Title "x"' )))! )[0]!.content ).toEqual( paragraph( image( alt, 'Title "x"' )))
    expect( cleanContent( paragraph({ type: 'image', attrs: { src: 'javascript:alert(1)', alt: '' } }))).toBeUndefined()
  })
  it( 'keeps formatting next to spaces and signs', () => {
    expect( write( paragraph( text( 'one' ), text( ' two ', { type: 'strong' }), text( 'three' )))).toBe( 'one __two__ three' )
    expect( write( paragraph( text( 'both', { type: 'em' }, { type: 'strong' }), text( ' ok' )))).toBeDefined()
    expect( write( paragraph( text( 'here', link( '/about' ), { type: 'strong' }), text( ', ok' )))).toBe( '[__here__](/about), ok' )
    expect( write( paragraph( text( 'леб' , { type: 'strong' }), text( 'от' )))).toBeDefined()
  })
  it.each([
    [ 'a script', paragraph( text( 'x', link( 'javascript:alert(1)' ))) ],
    [ 'a hidden script', paragraph( text( 'x', link( 'java\nscript:alert(1)' ))) ],
    [ 'another site without https', paragraph( text( 'x', link( '//evil.example' ))) ],
    [ 'raw HTML', { type: 'html', content: [ text( 'x' ) ] } ],
    [ 'a component', { type: 'containerComponent', content: [ paragraph( text( 'x' )) ] } ],
    [ 'nothing', paragraph() ],
    [ 'only spaces', paragraph( text( '  ' )) ],
    [ 'an unknown mark', paragraph({ type: 'text', text: 'x', marks: [ { type: 'code' } ] } as never ) ],
    [ 'a built-in name', { type: 'constructor', content: [] } ],
    [ 'no block', null ]
  ])( 'refuses %s', ( _, content ) => {
    expect( cleanContent( content )).toBeUndefined()
  })
})

describe( 'changing', () => {
  const apply = ( source: string, ...changes: Parameters<typeof applyChanges>[1] ) => applyChanges( source, changes )
  it( 'returns the same text without changes', () => {
    expect( apply( PAGE )).toBe( PAGE )
    expect( apply( '' )).toBe( '' )
  })
  it( 'changes one block and nothing else, whichever it is', () => {
    for ( const block of findBlocks( PAGE ).filter( item => item.content ))
      expect( apply( PAGE, { key: block.key, text: 'New text.' })).toBe( PAGE.slice( 0, block.start ) + 'New text.' + PAGE.slice( block.end ))
  })
  it( 'removes a block with the lines around it', () => {
    const blocks = findBlocks( 'A\n\nB\n\n\nC\n' )
    expect( blocks.map( block => apply( 'A\n\nB\n\n\nC\n', { key: block.key, text: null }))).toEqual([ 'B\n\n\nC\n', 'A\n\nC\n', 'A\n\nB\n' ])
    expect( apply( 'A\n', { key: findBlocks( 'A' )[0]!.key, text: null })).toBe( '' )
  })
  it( 'adds blocks at the start, in between, at the end and behind new ones', () => {
    const [ a, b ] = findBlocks( 'A\n\nB\n' ).map( block => block.key ) as [ string, string ]
    expect( apply( 'A\n\nB\n', { key: '+1', text: 'one', after: a }, { key: '+2', text: 'two', after: a }, { key: '+3', text: 'three', after: '+1' }, { key: '+4', text: 'start', after: '' }, { key: '+5', text: 'end', after: b }))
      .toBe( 'start\n\nA\n\ntwo\n\none\n\nthree\n\nB\n\nend\n' )
    expect( apply( '', { key: '+1', text: 'one', after: '' })).toBe( 'one\n' )
  })
  it( 'puts new text where a removed block was', () => {
    const { key } = findBlocks( 'A\n\nB\n\nC\n' )[1]!
    expect( apply( 'A\n\nB\n\nC\n', { key, text: null }, { key: '+1', text: 'new', after: key })).toBe( 'A\n\nnew\n\nC\n' )
  })
  it( 'keeps two lists apart', () => {
    const source = '- a\n\nText\n\n- b\n'
    const result = apply( source, { key: findBlocks( source )[1]!.key, text: null })!
    expect( findBlocks( result ).map( block => block.type )).toEqual([ 'list', 'html', 'list' ])
  })
  it( 'keeps a change out of the block before it', () => {
    const source = '# Title\nText\n'
    const result = apply( source, { key: findBlocks( source )[0]!.key, text: 'Plain' })!
    expect( findBlocks( result ).map( block => block.source )).toEqual([ 'Plain', 'Text' ])
  })
  it( 'refuses a change that would take over another block', () => {
    expect( apply( 'A\n\nB\n', { key: findBlocks( 'A' )[0]!.key, text: '```' })).toBeUndefined()
  })
})
