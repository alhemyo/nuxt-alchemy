import { nextTick } from 'vue'

import type { PageNode } from '../types'

/**
 * Classes of each kind of element, as the project's own components give them to texts. The editor makes its
 * elements itself, and they should look the same.
 */

export const looks: Record<string, Record<string, string>> = {}

const TAGS = [ 'p', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote', 'strong', 'em', 'a', 'img', 'pre' ]

/** What some of them can't do without. An image without an address isn't loaded. */

const PROPS: Record<string, Record<string, string>> = { a: { href: '#' }, img: { src: '', alt: '' }, pre: { code: 'pre', language: 'text' } }

/** Holds every kind of element once, to read its look from. */

export const SAMPLE = {
  body: {
    type:     'root',
    children: TAGS.map<PageNode>( tag => ({ tag, type: 'element', props: PROPS[tag] ?? {}, children: tag === 'img' ? [] : [{ type: 'text', value: tag }] }))
  }
}

const ATTEMPTS = 60

let isKnown = false

/** Reads the looks from the sample, once for the whole site. Components can take a moment to load. */

export async function readLooks( getSample: () => HTMLElement | null ) {

  for ( let attempt = 0; attempt < ATTEMPTS && !isKnown; attempt++ ) {

    await ( attempt ? new Promise( done => setTimeout( done, 25 )) : nextTick())

    isKnown = TAGS.every( tag => getSample()?.querySelector( tag ))

  }

  for ( const tag of TAGS ) {

    const element = getSample()?.querySelector( tag )
    const names   = element?.getAttributeNames().filter( name => name === 'class' || name.startsWith( 'data-v-' )) ?? []

    if ( element )
      looks[tag] = Object.fromEntries( names.map( name => [ name, element.getAttribute( name )! ]))

  }

  // Many sites put code into a frame with a button to copy it, and the space around it belongs to the frame

  const code  = getSample()?.querySelector( 'pre' )
  const frame = [ ...getSample()?.firstElementChild?.children ?? [] ].find( child => child.contains( code ?? null ))

  if ( looks.pre && frame && frame !== code ) {

    const { marginTop, marginBottom } = getComputedStyle( frame )

    looks.pre.style = `margin-top: ${marginTop}; margin-bottom: ${marginBottom}`

  }

}

export function hasLooks() {

  return isKnown

}
