import { watch, shallowReactive } from 'vue'

import type { Ref } from 'vue'

/** Every field on the page, with the name that ties its pencil to it. */

export const pencils = shallowReactive( new Map<HTMLElement, string>())

let count = 0

/**
 * Gives a field the pencil that says it can be changed.
 *
 * `PencilLayer` draws them all in one place, outside of the content. Inside, they would change the site: a browser
 * counts them as a line of a balanced title, and a selector such as `h2 + p` no longer fits.
 */

export function usePencil( element: Ref<HTMLElement | null> ) {

  watch( element, ( field, _, onCleanup ) => {

    // Without an image, there is a button with an icon of its own

    if ( !field?.classList.contains( 'alchemy-spot' ))
      return

    const name = `--alchemy-field-${++count}`

    field.style.setProperty( 'anchor-name', name )
    pencils.set( field, name )

    onCleanup(() => {
      field.style.removeProperty( 'anchor-name' )
      pencils.delete( field )
    })

  }, { flush: 'post', immediate: true })

}
