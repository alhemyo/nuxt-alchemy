import { toValue } from 'vue'
import { useNuxtApp } from '#imports'

import type { MaybeRefOrGetter } from 'vue'

interface HeadEntry {
  input:    unknown
  options?: { tagPriority?: unknown }
}

interface HeadInput {
  meta?:      MaybeRefOrGetter<unknown>
  title?:     MaybeRefOrGetter<unknown>
  /** What `useSeoMeta` was given. */
  _flatMeta?: MaybeRefOrGetter<{ ogImage?: MaybeRefOrGetter<unknown>, description?: MaybeRefOrGetter<unknown> }>
}

type PageText = 'image' | 'title' | 'description'

/**
 * Finds the title, description or picture a page has when editors write none: what its code sets, without what the
 * site adds to every title, such as its own name.
 */

export function getPageText( name: PageText ) {

  const { entries } = ( useNuxtApp().vueApp as unknown as { _context: { provides: { usehead?: { entries: Map<number, HeadEntry> } } } })._context.provides.usehead ?? {}

  const texts = [ ...entries?.values() ?? [] ]

    // What editors wrote has priority, and isn't what is asked for

    .filter( entry => entry.options?.tagPriority !== 'high' )
    .map( entry => readText( toValue( entry.input ) as HeadInput | undefined, name ))
    .filter( text => typeof text === 'string' && text )

  return texts.at( -1 ) as string | undefined

}

function readText( input: HeadInput | undefined, name: PageText ) {

  if ( name === 'title' )
    return toValue( input?.title )

  const flat = toValue( input?._flatMeta )
  const own  = name === 'image' ? readImage( toValue( flat?.ogImage )) : toValue( flat?.description )
  const tags = toValue( input?.meta )

  if ( own || !Array.isArray( tags ))
    return own

  const tag = ( tags as MaybeRefOrGetter<{ name?: unknown, property?: unknown, content?: MaybeRefOrGetter<unknown> }>[] ).map( item => toValue( item )).findLast( item => name === 'image' ? item?.property === 'og:image' : item?.name === 'description' )

  return toValue( tag?.content )

}

/** A page can give one picture or several, each as an address or with its size. */

function readImage( value: unknown ) {

  const first = toValue( Array.isArray( value ) ? value[0] : value ) as { url?: unknown } | string | undefined

  return typeof first === 'object' ? toValue( first?.url ) : first

}
