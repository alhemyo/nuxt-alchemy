import { join } from 'node:path'
import { parse } from 'vue/compiler-sfc'
import { it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'

// The panel is in the site's own page. A class with a common name, such as `section`, would get the site's styles too.

const FOLDER = 'src/runtime/editor'
const OWN    = /^(al|alchemy)-|^ProseMirror/

const parts = readdirSync( FOLDER ).filter( name => name.endsWith( '.vue' )).map( name => ({ name, ...parse( readFileSync( join( FOLDER, name ), 'utf8' )).descriptor }))

/** Finds the classes that styles are written for. */

function getStyled( css: string ) {
  const selectors = css.replace( /\/\*[^]*?\*\//g, '' ).match( /[^{};]+(?=\{)/g ) ?? []
  return selectors.filter( text => !text.trim().startsWith( '@' )).flatMap( text => [ ...text.matchAll( /\.([a-z][\w-]*)/gi ) ].map( match => match[1]! ))
}

/** Finds the classes in a template: fixed ones, and the names in `:class="{ name: isOn }"`. */

function getUsed( template: string ) {
  const fixed   = [ ...template.matchAll( /\sclass="([^"]*)"/g ) ].flatMap( match => match[1]!.split( /\s+/ ))
  const dynamic = [ ...template.matchAll( /\s:class="([^"]*)"/g ) ].flatMap( match => [ ...match[1]!.matchAll( /[{,]\s*'?([\w -]+?)'?\s*:/g ) ].flatMap( key => key[1]!.split( ' ' )))
  return [ ...fixed, ...dynamic ].filter( Boolean )
}

it( 'finds classes in every form', () => {
  expect( getStyled( '/* .no */ .a.b > :not(.c) { margin: 0.5em; } @media (x) { .d::before { top: 0; } }' )).toEqual([ 'a', 'b', 'c', 'd' ])
  expect( getUsed( '<p class="a b" :class="[ look, { c: isOn, \'d e\': isOff } ]" />' )).toEqual([ 'a', 'b', 'c', 'd', 'e' ])
})

it( 'has only class names that a site doesn\'t use', () => {
  const names = parts.flatMap(({ name, styles, template }) => [ ...getUsed( template?.content ?? '' ), ...styles.flatMap( style => getStyled( style.content )) ].map( own => `${name}: ${own}` ))
  expect( names.length ).toBeGreaterThan( 500 )
  expect( names.filter( own => !OWN.test( own.split( ': ' )[1]! ))).toEqual([])
})
