/** The editor of a text loads on its own, so something new takes a moment until it can be typed in. */

const FRAMES = 20

/**
 * Finds the first text to type in, inside something that was just added.
 *
 * @param label Only a text with this name
 */

export async function findText( getElement: () => Element | undefined, label?: string ) {

  for ( let frame = 0; frame < FRAMES; frame++ ) {

    await new Promise( done => requestAnimationFrame( done ))

    const texts = [ ...getElement()?.querySelectorAll<HTMLElement>( '.alchemy-text' ) ?? [] ]
    const text  = texts.find( element => !label || element.getAttribute( 'aria-label' ) === label )

    if ( text )
      return text

  }

  return undefined

}

/** What is there is only an example, so typing replaces it. */

export function selectText( element: HTMLElement ) {

  element.focus({ preventScroll: true })
  window.getSelection()?.selectAllChildren( element )

}
