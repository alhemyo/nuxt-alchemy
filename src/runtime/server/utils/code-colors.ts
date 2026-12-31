import type { PageNode, CodeColors } from '../../types'

// The colours of code are made while the site is built, as the tool for it is too big to run for editors. After a
// change, the lines that are still the same keep theirs. The others get them with the next build.

/** Takes over code blocks from the build, with their colours. */

export function addColors( nodes: PageNode[], built: PageNode[] ) {

  const code   = built.flatMap( findCode )
  const styles = built.filter( node => node.tag === 'style' )

  return code.length ? [ ...nodes.map( replace ), ...styles ] : nodes

  function replace( node: PageNode ): PageNode {

    if ( node.tag !== 'pre' )
      return node.children ? { ...node, children: node.children.map( replace ) } : node

    const similar = code.filter( item => item.props?.language === node.props?.language )

    return similar.find( item => isSame( item, node )) ?? colorLines( node, similar )

  }

}

function isSame( a: PageNode, b: PageNode ) {

  return [ 'code', 'filename' ].every( name => a.props?.[name] === b.props?.[name] ) && String( a.props?.highlights ) === String( b.props?.highlights )

}

function findCode( node: PageNode ): PageNode[] {

  return node.tag === 'pre' ? [ node ] : ( node.children ?? [] ).flatMap( findCode )

}

/** Colours the lines that are somewhere in the build already. */

function colorLines( node: PageNode, built: PageNode[] ): PageNode {

  const known      = new Map( built.flatMap( findLines ).map( line => [ readLine( line ), line ]))
  const lines      = readText( node ).replace( /\n$/, '' ).split( '\n' )
  const highlights = [ node.props?.highlights ?? [] ].flat().map( Number )

  if ( !lines.some( line => line.trim() && known.has( line )))
    return node

  const children = lines.map<PageNode>(( line, index ) => ({
    tag:      'span',
    type:     'element',
    props:    { class: highlights.includes( index + 1 ) ? 'line highlight' : 'line', line: index + 1 },
    children: [ ...( known.get( line )?.children ?? [ createText( line ) ] ).map( dropBreaks ), createText( '\n' ) ]
  }))

  const code = node.children?.find( child => child.tag === 'code' )

  return {
    ...node,
    props:    { ...node.props, className: built[0]!.props?.className },
    children: [{ ...code, tag: 'code', type: 'element', children }]
  }

}

function createText( value: string ): PageNode {

  return { type: 'text', value }

}

function dropBreaks( node: PageNode ): PageNode {

  return { ...node, ...node.value !== undefined && { value: node.value.replaceAll( '\n', '' ) }, ...node.children && { children: node.children.map( dropBreaks ) } }

}

function findLines( node: PageNode ): PageNode[] {

  return String( node.props?.class ?? '' ).split( ' ' ).includes( 'line' ) ? [ node ] : ( node.children ?? [] ).flatMap( findLines )

}

function readLine( line: PageNode ) {

  return readText( line ).replaceAll( '\n', '' )

}

function readText( node: PageNode ): string {

  return node.value ?? ( node.children ?? [] ).map( readText ).join( '' )

}

// ---- [ FOR THE EDITOR ]

/**
 * Lists which letters of a code block have which colour. The editor makes its elements itself.
 *
 * @param node The block as the page shows it
 * @param source Its text in the file
 */

export function readColors( node: PageNode | undefined, source: string ): CodeColors {

  const colors: CodeColors = { look: [ node?.props?.className ?? '' ].flat().join( ' ' ), pieces: [] }
  const shown = node ? findLines( node ) : []

  let position = 0

  for ( const [ index, line ] of source.split( '\n' ).entries()) {

    // Nuxt Content shows a tab as spaces, so the letters of that line are somewhere else

    if ( shown[index] && readLine( shown[index] ) === line )
      addPieces( shown[index], position )

    position += line.length + 1

  }

  return colors

  function addPieces( line: PageNode, start: number ) {

    let from = start

    for ( const piece of line.children ?? [] ) {

      const to   = from + readLine( piece ).length
      const look = piece.props?.class

      if ( typeof look === 'string' && to > from )
        colors.pieces.push([ from, to, look ])

      from = to

    }

  }

}
