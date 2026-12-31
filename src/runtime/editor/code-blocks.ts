import { schema } from './rich-text'
import { exitCode } from 'prosemirror-commands'
import { CODE_BLOCK } from '../shared/code'
import { Plugin, TextSelection } from 'prosemirror-state'
import { Decoration, DecorationSet } from 'prosemirror-view'

import type { Node } from 'prosemirror-model'
import type { Command, EditorState } from 'prosemirror-state'
import type { CodeColors } from '../types'

const INDENT = '  '

/** Finds the code block the cursor is in. */

export function getCode({ selection }: EditorState ) {

  const { $from, $to } = selection

  return $from.parent.type.name === CODE_BLOCK && $from.sameParent( $to ) ? $from.parent : undefined

}

/** Turns a line of three backticks into a code block, as in a Markdown file. A language can follow them. */

export const startCode: Command = ( state, dispatch ) => {

  const { $from, empty } = state.selection
  const [ , language ]   = $from.parent.textContent.match( /^```([\w+#-]*)$/ ) ?? []

  if ( !empty || $from.depth !== 1 || $from.parent.type !== schema.nodes.paragraph || language === undefined )
    return false

  const start = $from.before()
  const tr    = state.tr.replaceWith( start, $from.after(), schema.nodes[CODE_BLOCK]!.create({ info: language }))

  dispatch?.( tr.setSelection( TextSelection.create( tr.doc, start + 1 )).scrollIntoView())

  return true

}

/** Goes back to normal text when nothing was written. */

export const dropEmptyCode: Command = ( state, dispatch ) => {

  const code = getCode( state )

  if ( !code || code.content.size )
    return false

  dispatch?.( state.tr.setNodeMarkup( state.selection.$from.before(), schema.nodes.paragraph ))

  return true

}

/** Goes on below the code when it is the last part of the text, where there is nothing else to go to. */

export const leaveCode: Command = ( state, dispatch ) => {

  const { $from, empty } = state.selection
  const isAtEnd = empty && $from.parentOffset === $from.parent.content.size && $from.indexAfter( 0 ) === state.doc.childCount

  return Boolean( getCode( state )) && isAtEnd && exitCode( state, dispatch )

}

/** Moves the selected lines to the right or back. Without a selection, Tab adds spaces at the cursor. */

export function indentCode( isBack: boolean ): Command {

  return ( state, dispatch ) => {

    const code = getCode( state )

    if ( !code )
      return false

    const { from, to, empty, $from } = state.selection
    const { tr } = state

    if ( empty && !isBack ) {
      dispatch?.( tr.insertText( INDENT ).scrollIntoView())
      return true
    }

    // From the last line to the first, so the positions before it stay right

    for ( const line of findLines( code, $from.start(), from, to ).reverse()) {

      const spaces = line.text.match( /^(?: {1,2}|\t)/ )?.[0].length ?? 0

      if ( isBack && spaces )
        tr.delete( line.start, line.start + spaces )
      else if ( !isBack && line.text )
        tr.insertText( INDENT, line.start )

    }

    dispatch?.( tr.scrollIntoView())

    return true

  }

}

/** Finds the lines that are at least partly between two positions. */

function findLines( code: Node, start: number, from: number, to: number ) {

  let position = start

  return code.textContent.split( '\n' ).flatMap( text => {

    const line = { text, start: position }

    position += text.length + 1

    return line.start <= to && line.start + text.length >= from ? [ line ] : []

  })

}

/** Changes what is said about the code at the cursor, such as its language. */

export function setCodeInfo( info: string ): Command {

  return ( state, dispatch ) => {

    const code = getCode( state )

    if ( !code || code.attrs.info === info )
      return false

    dispatch?.( state.tr.setNodeAttribute( state.selection.$from.before(), 'info', info ))

    return true

  }

}

/** Takes out the whole code block at the cursor. */

export const removeCode: Command = ( state, dispatch ) => {

  const { $from } = state.selection

  if ( !getCode( state ))
    return false

  // A text is never without a paragraph

  const isOnly = state.doc.childCount === 1
  const tr     = isOnly ? state.tr.replaceWith( 0, state.doc.content.size, schema.nodes.paragraph!.create()) : state.tr.delete( $from.before(), $from.after())

  dispatch?.( tr.scrollIntoView())

  return true

}

// ---- [ COLOURS ]

/** Keeps the colours that the code has on the page, also around what is typed. */

export function colorCode( colors: CodeColors[] ) {

  return new Plugin<DecorationSet>({
    state: {
      init:  ( _, { doc }) => DecorationSet.create( doc, createColors( doc, colors )),
      apply: ( tr, set ) => set.map( tr.mapping, tr.doc )
    },
    props: {
      decorations( state ) {

        return this.getState( state )

      }
    }
  })

}

function createColors( doc: Node, colors: CodeColors[] ) {

  const decorations = [] as Decoration[]

  let index = 0

  doc.forEach(( node, position ) => {

    const color = node.type.name === CODE_BLOCK ? colors[index++] : undefined

    if ( !color )
      return

    if ( color.look )
      decorations.push( Decoration.node( position, position + node.nodeSize, { class: color.look }))

    for ( const [ from, to, look ] of color.pieces )
      decorations.push( Decoration.inline( position + 1 + from, position + 1 + to, { class: look }))

  })

  return decorations

}
