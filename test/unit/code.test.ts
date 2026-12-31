import { schema, getKind, convertTo } from '../../src/runtime/editor/rich-text'
import { addColors, readColors } from '../../src/runtime/server/utils/code-colors'
import { it, vi, expect, describe } from 'vitest'
import { EditorState, TextSelection } from 'prosemirror-state'
import { findBlocks, applyChanges } from '../../src/runtime/server/utils/markdown'
import { mergeTexts, readDocument, writeDocument, describeChanges } from '../../src/runtime/server/utils/text-changes'
import { setLanguage, setFileName, getLanguage, getFileName } from '../../src/runtime/shared/code'

import {
  getCode,
  colorCode,
  leaveCode,
  startCode,
  indentCode,
  removeCode,
  setCodeInfo,
  dropEmptyCode
} from '../../src/runtime/editor/code-blocks'

import type { Command } from 'prosemirror-state'
import type { PageNode, BlockContent } from '../../src/runtime/types'

// Nothing was deleted

vi.mock( '../../src/runtime/server/utils/image-state', () => ({ keepImage: () => false, isMarkedDeleted: () => false, getDeletedImages: () => new Set() }))

const PAGE = `Install it:

\`\`\`ts [nuxt.config.ts] {1,3}
export default {
  a:  1,

\tb: '*x* [y](z)'
}
\`\`\`

Done.
`

const code = ( text: string, info = '' ): BlockContent => ({ type: 'code_block', attrs: { info }, content: text ? [{ type: 'text', text }] : [] })

function edit( text: string, change: ( parts: BlockContent[] ) => void, isSimple = false ) {
  const doc = structuredClone( readDocument( findBlocks( text )))
  change( doc.content! )
  return writeDocument( doc, text, isSimple )
}

function getText( text: string ) {
  return findBlocks( text ).filter( block => block.type === 'code' ).map( block => block.content?.content![0]!.text )
}

describe( 'code in a file', () => {
  it( 'is read with every space, and what is said about it', () => {
    expect( findBlocks( PAGE )[1]!.content ).toEqual( code( 'export default {\n  a:  1,\n\n\tb: \'*x* [y](z)\'\n}', 'ts [nuxt.config.ts] {1,3}' ))
    expect( findBlocks( '```\n```\n' )[0]!.content ).toBeUndefined()
  })
  it( 'changes only where someone typed', () => {
    const change = ( from: string, to: string ) => edit( PAGE, parts => { parts[1]!.content![0]!.text = parts[1]!.content![0]!.text!.replace( from, to ) })
    expect( change( '', '' )).toBe( PAGE )
    expect( change( '  a:  1,', '  a:  2,\n    c:   3,' )).toBe( PAGE.replace( '  a:  1,', '  a:  2,\n    c:   3,' ))
    expect( change( '\tb', '\t\tb' )).toBe( PAGE.replace( '\tb', '\t\tb' ))
  })
  it.each([
    '# not a heading', '- a\n- b', '```\ninside\n```', '~~~', '::callout\nx\n::', '---\na: 1\n---', '<b>&amp;</b>', '  starts further in', '{{ $doc.title }}', 'a\n\n\n\nb', '\\*', '[^1]: x', '````md\n```\n````', '<!-- x -->', '*a*  _b_ `c`'
  ])( 'keeps %j as it was typed', text => {
    const result = edit( PAGE, parts => { parts[1] = code( text, 'md' ) })
    expect( getText( result )).toEqual([ text ])
    expect( findBlocks( result )).toHaveLength( 3 )
    expect( result ).toMatch( /^Install it:\n\n[^]*\n\nDone\.\n$/ )
  })
  it( 'keeps the kind of signs around it, and what is indented', () => {
    expect( edit( 'A\n\n~~~js\na\n~~~\n', parts => { parts[1] = code( 'b', 'js' ) })).toBe( 'A\n\n~~~js\nb\n~~~\n' )
    expect( getText( edit( 'A\n\n    a\n      b\n', parts => { parts[1] = code( 'a\n  c' ) }))).toEqual([ 'a\n  c' ])
  })
  it( 'can be added, removed, and left empty', () => {
    expect( edit( 'A\n', parts => parts.push( code( 'npm i', 'sh' )))).toBe( 'A\n\n```sh\nnpm i\n```\n' )
    expect( edit( PAGE, parts => parts.splice( 1, 1 ))).toBe( 'Install it:\n\nDone.\n' )
    for ( const text of [ '', '  ', ' \n\n ' ])
      expect( edit( 'A\n', parts => parts.push( code( text )))).toBe( 'A\n' )
  })
  it( 'has no signs that a file should not have, and nothing else inside', () => {
    expect( getText( edit( 'A\n', parts => parts.push( code( 'a\r\nb\u0000\u001b[0m\n' ))))).toEqual([ 'a\nb[0m' ])
    expect( edit( 'A\n', parts => parts.push( code( 'a', 'js\n```\n<script>' )))).not.toMatch( /^<script>/m )
    expect(() => edit( 'A\n', parts => parts.push({ ...code( '' ), content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }] }))).toThrow( 'can\'t be saved' )
  })
  it( 'isn\'t new in a field, but can be changed there', () => {
    expect(() => edit( 'A', parts => parts.push( code( 'x' )), true )).toThrow( 'quotes and code' )
    expect( edit( '```\nx\n```', parts => { parts[0] = code( 'y' ) }, true )).toBe( '```\ny\n```' )
  })
  it( 'is combined with what someone else changed, and asks when both did', () => {
    const mine = edit( PAGE, parts => { parts[1] = code( 'mine', 'ts' ) })
    expect( mergeTexts( PAGE, mine, PAGE.replace( 'Done.', 'Ready.' )).text ).toBe( mine.replace( 'Done.', 'Ready.' ))
    expect( mergeTexts( PAGE, mine, PAGE.replace( 'a:  1', 'a:  9' )).conflicts ).toHaveLength( 1 )
    expect( describeChanges( PAGE, mine ).after ).toBe( 'mine' )
  })
  it( 'can stand next to anything else', () => {
    const [ first ] = findBlocks( 'A\nB\n' )
    expect( getText( applyChanges( 'A\nB\n', [{ key: '+1', text: '```\nx\n```', after: first!.key }])! )).toEqual([ 'x' ])
  })
})

describe( 'the line above code', () => {
  it( 'names a language and a file, and keeps the rest', () => {
    expect([ getLanguage( 'ts [a.ts] {1}' ), getFileName( 'ts [a.ts] {1}' ) ]).toEqual([ 'ts', 'a.ts' ])
    expect([ getLanguage( '[a.ts]' ), getLanguage( 'ts{1}' ), getFileName( 'ts' ) ]).toEqual([ '', 'ts', '' ])
    expect( setLanguage( 'ts [a.ts] {1}', 'js' )).toBe( 'js [a.ts] {1}' )
    expect( setLanguage( 'ts', '' )).toBe( '' )
    expect( setLanguage( '', 'c++ x`' )).toBe( 'c++' )
    expect( setFileName( 'ts {1}', 'b.ts' )).toBe( 'ts [b.ts] {1}' )
    expect( setFileName( 'ts [a.ts] {1}', '' )).toBe( 'ts {1}' )
    expect( setFileName( 'ts [a.ts] {1}', ' $&`\n.ts ' )).toBe( 'ts [$& .ts] {1}' )
    expect( setFileName( '', 'a.ts' )).toBe( '[a.ts]' )
  })
})

// ---- [ TYPING ]

function open( ...parts: BlockContent[] ) {
  return EditorState.create({ doc: schema.nodeFromJSON({ type: 'doc', content: parts }) })
}

const paragraph = ( text = '' ): BlockContent => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] })
const select    = ( state: EditorState, from: number, to = from ) => state.apply( state.tr.setSelection( TextSelection.create( state.doc, from, to )))

function run( state: EditorState, command: Command ) {
  let next = state
  const isDone = command( state, tr => { next = state.apply( tr ) })
  return { isDone, state: next, parts: ( next.doc.toJSON() as BlockContent ).content! }
}

describe( 'typing code', () => {
  it( 'starts with three signs in an empty paragraph', () => {
    expect( run( select( open( paragraph( '```ts' )), 6 ), startCode )).toMatchObject({ isDone: true, parts: [{ type: 'code_block', attrs: { info: 'ts' } }] })
    expect( run( select( open( paragraph( 'a ```' )), 6 ), startCode ).isDone ).toBe( false )
    expect( run( select( open( code( '```' )), 4 ), startCode ).isDone ).toBe( false )
  })
  it( 'moves lines to the right and back', () => {
    const state = open( code( 'a\n\n  b\nc' ))
    expect( run( select( state, 2 ), indentCode( false )).parts[0]!.content![0]!.text ).toBe( 'a  \n\n  b\nc' )
    const moved = run( select( state, 1, 6 ), indentCode( false ))
    expect( moved.parts[0]!.content![0]!.text ).toBe( '  a\n\n    b\nc' )
    expect( run( moved.state, indentCode( true )).parts[0]!.content![0]!.text ).toBe( 'a\n\n  b\nc' )
    expect( run( select( open( paragraph( 'a' )), 1 ), indentCode( false )).isDone ).toBe( false )
  })
  it( 'goes on below when it is the last part, and back to text when it is empty', () => {
    expect( run( select( open( code( 'a' )), 2 ), leaveCode ).parts ).toHaveLength( 2 )
    expect( run( select( open( code( 'a' )), 1 ), leaveCode ).isDone ).toBe( false )
    expect( run( select( open( code( 'a' ), paragraph( 'b' )), 2 ), leaveCode ).isDone ).toBe( false )
    expect( run( select( open( code( '' )), 1 ), dropEmptyCode ).parts ).toMatchObject([{ type: 'paragraph' }])
    expect( run( select( open( code( 'a' )), 1 ), dropEmptyCode ).isDone ).toBe( false )
  })
  it( 'is described and removed from the bar, but not turned into a heading', () => {
    const state = select( open( paragraph( 'b' ), code( 'a', 'ts' )), 5 )
    expect([ getKind( state ), getCode( state )?.textContent ]).toEqual([ 'code_block', 'a' ])
    expect( run( state, setCodeInfo( 'js' )).parts[1]!.attrs ).toEqual({ info: 'js' })
    expect( run( state, setCodeInfo( 'ts' )).isDone ).toBe( false )
    expect( run( state, removeCode ).parts ).toHaveLength( 1 )
    expect( run( select( open( code( 'a' )), 1 ), removeCode ).parts ).toMatchObject([{ type: 'paragraph' }])
    expect( run( state, convertTo( 'heading-2' )).isDone ).toBe( false )
  })
})

// ---- [ COLOURS ]

const text = ( value: string ): PageNode => ({ type: 'text', value })
const node = ( tag: string, props: Record<string, unknown>, ...children: PageNode[] ): PageNode => ({ tag, props, type: 'element', children })
const line = ( number: number, ...children: PageNode[] ) => node( 'span', { line: number, class: 'line' }, ...children )
const read = ( item: PageNode ): string => item.value ?? ( item.children ?? [] ).map( read ).join( '' )

const built = [
  node( 'pre', { code: 'let a\nlet b\n', language: 'ts', className: 'shiki' }, node( 'code', {},
    line( 1, node( 'span', { class: 'red' }, text( 'let' )), node( 'span', { class: 'blue' }, text( ' a\n' ))),
    line( 2, node( 'span', { class: 'red' }, text( 'let' )), node( 'span', { class: 'blue' }, text( ' b' )))
  )),
  node( 'style', {}, text( '.red{}' ))
]

const plain = ( value: string, props = {}) => node( 'pre', { code: value, language: 'ts', ...props }, node( 'code', {}, text( value )))

describe( 'the colours of code', () => {
  it( 'come from the build, and stay on the lines that are the same', () => {
    expect( addColors([ plain( 'let a\nlet b\n' ) ], built )[0] ).toBe( built[0] )
    const [ changed, style ] = addColors([ plain( 'let b\nnew\nlet a\n', { highlights: [ 2 ] }) ], built )
    expect( read( changed! )).toBe( 'let b\nnew\nlet a\n' )
    expect( changed!.props!.className ).toBe( 'shiki' )
    expect( changed!.children![0]!.children!.map( item => [ item.props!.class, item.children!.map( piece => piece.props?.class ) ])).toEqual([
      [ 'line', [ 'red', 'blue', undefined ] ], [ 'line highlight', [ undefined, undefined ] ], [ 'line', [ 'red', 'blue', undefined ] ]
    ])
    expect( style ).toBe( built[1] )
  })
  it( 'aren\'t taken from another language, and a new file name shows', () => {
    const other = plain( 'let a\n', { language: 'js' })
    expect( addColors([ other ], built )[0] ).toBe( other )
    expect( addColors([ plain( 'let a\nlet b\n', { filename: 'a.ts' }) ], built )[0]!.props ).toMatchObject({ filename: 'a.ts', className: 'shiki' })
  })
  it( 'reach the editor by letter, and move along with what is typed', () => {
    const colors = readColors( built[0], 'let a\nlet b' )
    expect( colors ).toEqual({ look: 'shiki', pieces: [ [ 0, 3, 'red' ], [ 3, 5, 'blue' ], [ 6, 9, 'red' ], [ 9, 11, 'blue' ] ] })
    expect( readColors( built[0], '\tlet a\nlet b' ).pieces ).toHaveLength( 2 )
    expect( readColors( undefined, 'x' )).toEqual({ look: '', pieces: [] })
    const plugin = colorCode([ colors ])
    const state  = EditorState.create({ doc: schema.nodeFromJSON({ type: 'doc', content: [ code( 'let a\nlet b' ) ] }), plugins: [ plugin ] })
    const find   = ( next: EditorState ) => plugin.getState( next )!.find().map(({ from, to }) => [ from, to ])
    expect( find( state )).toHaveLength( 5 )
    expect( find( state.apply( state.tr.insertText( 'x\n', 1 )))).toContainEqual([ 3, 6 ])
  })
})
