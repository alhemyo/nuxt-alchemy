import { waitFor } from './steps'

const DURATION = 1900

/** Fully lit for about a second, so it is noticed, and then slowly back to the faint line. */

const STEPS = [
  { '--al-light': '100%' },
  { '--al-light': '100%', 'offset': 0.5, 'easing': 'ease-out' },
  { '--al-light': '40%' }
]

let light: Animation | undefined

/** Changes when a newer light takes over, or editing ends. */

let turn = 0

/**
 * Lights up everything that can be changed on the page, for a moment.
 *
 * Only one value on the whole page is animated, never the fields themselves: they may have an animation of the site.
 */

export async function lightUpMarks() {

  hideMarks()

  const own = turn

  if ( window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches )
    return

  // The first time, the editor of a field is still on its way

  const spot = await waitFor(() => document.querySelector( '.alchemy-spot' ))

  if ( spot && own === turn )
    light = document.documentElement.animate( STEPS, DURATION )

}

/** Stops the light. The faint line belongs to the fields, and goes with them. */

export function hideMarks() {

  turn++
  light?.cancel()
  light = undefined

}
