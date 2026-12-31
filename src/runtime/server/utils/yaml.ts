import { isGroup } from '../../shared/fields'
import { isDeepStrictEqual } from 'node:util'
import { isMap, isSeq, isScalar, stringify, parseDocument } from 'yaml'

import type { ListEntry } from './lists'
import type { FieldValue } from '../../types'
import type { Pair, Scalar, YAMLMap, YAMLSeq } from 'yaml'

/** Names of groups and positions in lists, as they are in the file. */

export type FilePath = ( string | number )[]

/** Text to put in place of a part of the source. Start and end are equal when it only adds something. */

interface Edit {
  end:   number
  text:  string
  start: number
}

/** Writes what comes after a colon, given the indentation of lines below it. */

type Writer = ( indent: string ) => string

/** What a path leads to. Missing parts are left over in `rest`. */

interface Target {
  key?:   Scalar
  map?:   YAMLMap
  node:   unknown
  rest:   string[]

  // Missing for a group on one line, which has no place to add a line to

  indent: string | undefined
}

// ---- [ READING AND WRITING ]

/** Reads YAML source, or returns undefined when it has errors. */

export function readYaml( source: string ) {

  const document = parseDocument( source )

  if ( document.errors.length )
    return undefined

  try {

    return ( document.toJS() ?? {}) as Record<string, unknown>

  }
  catch {

    // Such as a reference to something that isn't there

    return undefined

  }

}

/**
 * Sets one field in YAML source and leaves every other character as it was. A missing field is added
 * at the end of its group.
 *
 * @param value Undefined removes the field with its line
 * @returns undefined when the change can't be made without affecting something else
 */

export function writeYamlField( source: string, path: FilePath, value: FieldValue | null | undefined ) {

  if ( value === undefined )
    return applyEdit( source, path, () => undefined, [ target => removeField( source, target ) ])

  // Prefer the plain form, with a line for each line of a long text. Quotes always work, but keep line
  // breaks on one line.

  const isLong  = typeof value === 'string' && value.includes( '\n' )
  const writers = [
    ...isLong ? [ ( indent: string ) => writeLongText( value, indent, getLineBreak( source )) ] : [],
    () => stringify( value, { lineWidth: 0 }).trimEnd(),
    () => JSON.stringify( value )
  ]

  return applyEdit( source, path, () => value, writers.map( write => target => writeValue( source, target, write )))

}

/**
 * Adds, removes and moves items of a list in YAML source. Items keep their own text and comments.
 *
 * @returns undefined when the change can't be made without affecting something else
 */

export function writeYamlList( source: string, path: FilePath, entries: ListEntry[] ) {

  const getItems = ( current: unknown ) => {
    const items = Array.isArray( current ) ? current : []
    return entries.map( entry => 'from' in entry ? items[entry.from] : entry.value )
  }

  return applyEdit( source, path, getItems, [
    target => writeItems( source, target, entries, stringifyPlain ),
    target => writeItems( source, target, entries, JSON.stringify )
  ])

}

/** Tries ways to make a change, and parses each result again to prove that nothing else changed. */

function applyEdit( source: string, path: FilePath, getValue: ( current: unknown ) => unknown, attempts: (( target: Target ) => Edit | undefined )[] ) {

  const document = parseDocument( source )
  const expected = readYaml( source )
  const target   = document.errors.length ? undefined : findTarget( source, document.contents, path )

  if ( !expected || !target )
    return undefined

  changeData( expected, path, getValue )

  return attempts
    .map( attempt => attempt( target ))
    .filter( edit => edit !== undefined )
    .map(({ end, text, start }) => source.slice( 0, start ) + text + source.slice( end ))
    .find( result => isDeepStrictEqual( readYaml( result ), expected ))

}

/** Makes the same change to plain data, to compare the result with. */

function changeData( data: Record<string, unknown>, path: FilePath, getValue: ( current: unknown ) => unknown ) {

  const last = path.at( -1 )!

  const parent = path.slice( 0, -1 ).reduce<Record<string, unknown>>(( group, key ) => {
    group[key] ??= {}
    return group[key] as Record<string, unknown>
  }, data )

  // A single value where a group should be. The search for the target refuses that too.

  if ( !isGroup( parent ) && !Array.isArray( parent ))
    return

  const value = getValue( parent[last] )

  if ( value === undefined )
    delete parent[last]
  else
    parent[last] = value

}

// ---- [ FINDING PLACES ]

/** Follows the path as far as the file goes. */

function findTarget( source: string, root: unknown, path: FilePath ): Target | undefined {

  // A file can be empty, or hold nothing but comments

  if ( root === null || ( isScalar( root ) && root.value === null ))
    return { node: undefined, rest: path.map( String ), indent: '' }

  let target: Target = { node: root, rest: [], indent: '' }

  for ( const [ index, key ] of path.entries()) {

    const { node } = target

    // Other places in the file can point to an anchored part, and would change with it

    if ( hasAnchor( node ))
      return undefined

    if ( isSeq( node ) && typeof key === 'number' ) {

      target = { node: node.items[key], rest: [], indent: '' }
      continue

    }

    // A group without anything in it: `hero:` or `hero: {}`

    if ( isEmpty( node ))
      return { ...target, rest: path.slice( index ).map( String ) }

    if ( !isMap( node ))
      return undefined

    const indent = getIndent( source, node )
    const pair  = node.items.find( item => isScalar( item.key ) && item.key.value === key ) as Pair<Scalar, unknown> | undefined

    if ( !pair )
      return { map: node, node: undefined, rest: path.slice( index ).map( String ), indent }

    target = { key: pair.key, map: node, node: pair.value, rest: [], indent }

  }

  return hasAnchor( target.node ) ? undefined : target

}

function hasAnchor( node: unknown ) {

  return Boolean(( node as { anchor?: string } | null | undefined )?.anchor )

}

function isEmpty( node: unknown ) {

  if ( isMap( node ) || isSeq( node ))
    return !node.items.length

  return isScalar( node ) && node.value === null

}

/** Finds where the text of a value ends. */

function findEnd( node: unknown ): number | undefined {

  const isBlock = ( isMap( node ) || isSeq( node )) && !node.flow && node.items.length

  if ( isBlock ) {

    const last = node.items.at( -1 )

    return findEnd( isMap( node ) ? ( last as Pair ).value : last )

  }

  return ( node as { range?: number[] } | null | undefined )?.range?.[1]

}

/** Finds the start of the line after the one that holds a position. */

function findNextLine( source: string, position: number ) {

  // Long text ends with its line break

  if ( position > 0 && source.charAt( position - 1 ) === '\n' )
    return position

  const lineBreak = source.indexOf( '\n', position )

  return lineBreak === -1 ? source.length : lineBreak + 1

}

function findLineStart( source: string, position: number ) {

  return position === 0 ? 0 : source.lastIndexOf( '\n', position - 1 ) + 1

}

/**
 * Reads the spaces before the fields of a group. In a list, the first field follows a dash.
 *
 * @returns undefined for a group on one line, such as `{ a: 1 }`
 */

function getIndent( source: string, map: YAMLMap ) {

  const start  = ( map.items[0]?.key as Scalar | undefined )?.range?.[0]
  const indent = start === undefined ? undefined : source.slice( findLineStart( source, start ), start )

  return map.flow || !indent?.match( /^ *(- +)?$/ ) ? undefined : indent.replace( '-', ' ' )

}

function getLineBreak( source: string ) {

  return source.includes( '\r\n' ) ? '\r\n' : '\n'

}

// ---- [ FIELDS ]

/** Writes a text over several lines, which is easier to read and to compare. */

function writeLongText( text: string, indent: string, lineBreak: string ) {

  return [ '|-', ...text.split( '\n' ).map( line => line && indent + line ) ].join( lineBreak )

}

function writeValue( source: string, target: Target, write: Writer ): Edit | undefined {

  const { node, rest } = target

  const isWritten = isScalar( node ) && Boolean( node.source )

  if ( rest.length || ( isEmpty( node ) && !isWritten ))
    return addField( source, target, indent => ` ${write( indent )}` )

  if ( !isScalar( node ) || !node.range )
    return undefined

  const [ start, end ] = node.range

  return { end, start, text: write( `${target.indent ?? ''}  ` ) + ( source.slice( start, end ).endsWith( '\n' ) ? '\n' : '' ) }

}

/** Writes a field that isn't there yet, or has nothing after its colon. */

function addField( source: string, { key, map, node, rest, indent }: Target, write: Writer ): Edit | undefined {

  const lineBreak = getLineBreak( source )

  if ( indent === undefined )
    return undefined

  // `title:` or `faq: []`. A comment on that line stays there.

  if ( key ) {

    const start    = source.indexOf( ':', key.range![1] ) + 1
    const end      = Math.max( start, findEnd( node ) ?? start )
    const next     = findNextLine( source, end )
    const comment  = source.slice( end, next ).trim()
    const text     = rest.length ? lineBreak + writeLines( rest, `${indent}  `, lineBreak, write ) : write( `${indent}  ` )
    const isInline = !text.startsWith( lineBreak )

    return {
      start,
      end:  next,
      text: ( isInline ? text : '' ) + ( comment && ` ${comment}` ) + ( isInline ? '' : text ) + lineBreak
    }

  }

  const position = map ? findEnd( map ) ?? findEnd( map.items.at( -1 )?.key ) : source.length

  if ( position === undefined )
    return undefined

  const start  = findNextLine( source, position )
  const isOpen = start > 0 && source.charAt( start - 1 ) !== '\n'

  return { start, end: start, text: ( isOpen ? lineBreak : '' ) + writeLines( rest, indent, lineBreak, write ) + lineBreak }

}

/** Writes each group on its own line, and the value after the last one. */

function writeLines( path: string[], indent: string, lineBreak: string, write: Writer ) {

  const lines = path.map(( key, index ) => `${indent}${'  '.repeat( index )}${stringify( key ).trimEnd()}:` )

  return lines.join( lineBreak ) + write( `${indent}${'  '.repeat( path.length )}` )

}

function removeField( source: string, { key, map, node, rest, indent }: Target ): Edit | undefined {

  // It is already gone

  if ( rest.length )
    return { end: 0, text: '', start: 0 }

  if ( !map || !key?.range || indent === undefined )
    return undefined

  const start     = key.range[0]
  const lineStart = findLineStart( source, start )
  const end       = findNextLine( source, findEnd( node ) ?? key.range[1] )
  const isInItem  = source.slice( lineStart, start ).includes( '-' )
  const position  = map.items.findIndex( pair => pair.key === key )

  if ( map.items.length === 1 )
    return isInItem ? { end, start, text: `{}${getLineBreak( source )}` } : emptyGroup( source, lineStart, end )

  // The next field takes the place behind the dash

  if ( isInItem && position === 0 ) {

    const next = ( map.items[1]?.key as Scalar ).range![0]

    return source.slice( end, next ).trim() ? undefined : { end: next, text: '', start }

  }

  return { end, text: '', start: lineStart }

}

/** Removes the last field of a group, but keeps the group, which a page may rely on. */

function emptyGroup( source: string, start: number, end: number ): Edit | undefined {

  // Only comments above means that it was the last field of the whole file

  if ( !source.slice( 0, start ).replace( /^\s*#.*$/gm, '' ).trim())
    return { end, text: '', start }

  const above = findLineStart( source, Math.max( 0, start - 1 ))
  const line  = source.slice( above, start ).match( /^([^#]*?:)([ \t]*(?:#.*)?\r?\n)$/ )

  return line ? { end, start: above, text: `${line[1]} {}${line[2]}` } : undefined

}

// ---- [ LISTS ]

function writeItems( source: string, target: Target, entries: ListEntry[], stringifyValue: ( value: unknown ) => string ): Edit | undefined {

  const { node, rest } = target

  if ( rest.length || isEmpty( node )) {

    const lineBreak = getLineBreak( source )

    return addField( source, target, indent => entries
      .map( entry => 'value' in entry ? lineBreak + writeItem( entry.value, indent, lineBreak ) : '' )
      .join( '' )
    )

  }

  if ( !isSeq( node ))
    return undefined

  return node.flow ? writeInlineItems( source, node, entries, stringifyValue ) : writeBlockItems( source, node, target.key, entries )

}

/** Rewrites a list on one line, such as `[ a, b ]`. */

function writeInlineItems( source: string, list: YAMLSeq, entries: ListEntry[], stringifyValue: ( value: unknown ) => string ): Edit | undefined {

  const [ start, end ] = list.range!
  const current        = source.slice( start, end )

  // There is no telling which item a comment belongs to

  if ( /(^|\s)#/.test( current ))
    return undefined

  const space = /^\[\s/.test( current ) && entries.length ? ' ' : ''

  const texts = entries.map( entry => {

    if ( 'value' in entry )
      return stringifyValue( entry.value )

    const range = ( list.items[entry.from] as Scalar ).range!

    return source.slice( range[0], range[1] )

  })

  return { end, start, text: `[${space}${texts.join( ', ' )}${space}]` }

}

/** Rearranges the lines of a list. A comment above an item belongs to it, and blank lines stay in place. */

function writeBlockItems( source: string, list: YAMLSeq, key: Scalar | undefined, entries: ListEntry[] ): Edit | undefined {

  if ( !key )
    return undefined

  const lineBreak = getLineBreak( source )
  const colon     = source.indexOf( ':', key.range![1] ) + 1
  const start     = findNextLine( source, colon )
  const blocks    = readBlocks( source, list, start )

  if ( !blocks )
    return undefined

  // A list without items needs brackets, or it would be empty in another way

  if ( !entries.length )
    return { end: blocks.end, start: colon, text: ` []${source.slice( colon, start )}` }

  const spaces = blocks.items.map( block => block.space )

  const text = entries.map(( entry, index ) => {
    const block = 'from' in entry ? blocks.items[entry.from]!.text : writeItem( entry.value, blocks.indent, lineBreak ) + lineBreak
    return ( spaces[index] ?? spaces.at( -1 )! ) + block
  })

  return { start, end: blocks.end, text: text.join( '' ) }

}

/**
 * Splits a list into the lines of each item.
 *
 * @returns undefined when an item doesn't start on the line of its dash
 */

function readBlocks( source: string, list: YAMLSeq, start: number ) {

  const items: { text: string, space: string }[] = []

  let end    = start
  let indent = ''

  for ( const item of list.items as Scalar[] ) {

    const position = item?.range?.[0]
    const last     = findEnd( item )
    const dash     = position === undefined ? undefined : source.slice( findLineStart( source, position ), position ).match( /^( *)- +$/ )

    if ( !dash || last === undefined )
      return undefined

    const next  = findNextLine( source, last )
    const lines = source.slice( end, next )
    const space = lines.match( /^(?:[ \t]*\r?\n)*/ )![0]
    const text  = lines.slice( space.length )

    items.push({ space, text: text.endsWith( '\n' ) ? text : text + getLineBreak( source ) })

    end    = next
    indent = dash[1]!

  }

  return { end, items, indent }

}

function writeItem( value: unknown, indent: string, lineBreak: string ) {

  const lines = stringify( value, { lineWidth: 0 }).trimEnd().split( '\n' )

  return lines
    .map(( line, index ) => index ? line && `${indent}  ${line}` : `${indent}- ${line}` )
    .join( lineBreak )

}

function stringifyPlain( value: unknown ) {

  return typeof value === 'string' ? stringify( value, { lineWidth: 0 }).trimEnd() : JSON.stringify( value )

}
