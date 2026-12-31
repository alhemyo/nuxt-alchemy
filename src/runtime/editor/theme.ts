import { ref, watch } from 'vue'

const KEY = 'alchemy-theme'

/** Whether the editor is dark. The site keeps its own colours. */

export const isDark  = ref( false )

/** Whether the screen is as narrow as a phone's. */

export const isPhone = ref( false )

/** Whether this is Safari on an iPhone or an iPad, or another browser there, which is Safari inside. */

export const isIos    = ref( false )

/** How much of the page a phone's keyboard covers, in pixels. */

export const keyboard = ref( 0 )

/** Starts with what was chosen here before. Without a choice, the editor follows the device. */

export function startTheme() {

  const device = window.matchMedia( '(prefers-color-scheme: dark)' )
  const phone  = window.matchMedia( '(max-width: 640px)' )

  isDark.value  = readChoice() ?? device.matches
  isPhone.value = phone.matches
  isIos.value   = CSS.supports( '-webkit-touch-callout', 'none' )

  device.addEventListener( 'change', ({ matches }) => isDark.value = readChoice() ?? matches )
  phone.addEventListener( 'change', ({ matches }) => isPhone.value = matches )

  stopFocusZoom()

  const screen = window.visualViewport

  screen?.addEventListener( 'resize', readKeyboard )
  screen?.addEventListener( 'scroll', readKeyboard )

  // Forms on the page belong to the site's own app, so all of them look here

  watch( isDark, isOn => document.documentElement.toggleAttribute( 'data-alchemy-dark', isOn ), { immediate: true })

}

/**
 * Keeps an iPhone from zooming in on every small input. Editors can still zoom with two fingers there, as it
 * only ignores this for its own zoom. Other phones don't zoom in by themselves, and would block the fingers.
 */

function stopFocusZoom() {

  const viewport = document.querySelector<HTMLMetaElement>( 'meta[name="viewport"]' )

  if ( viewport && isIos.value && !viewport.content.includes( 'maximum-scale' ))
    viewport.content += ', maximum-scale=1'

}

function readKeyboard() {

  const { height, scale, offsetTop } = window.visualViewport!

  // Zooming in makes the visible part smaller too

  keyboard.value = scale === 1 ? Math.max( 0, Math.round( window.innerHeight - height - offsetTop )) : 0

}

export function toggleTheme() {

  isDark.value = !isDark.value

  try {

    localStorage.setItem( KEY, isDark.value ? 'dark' : 'light' )

  }
  catch {

    // Some browsers keep nothing in private windows. The choice then lasts until the page is loaded again.

  }

}

function readChoice() {

  try {

    const choice = localStorage.getItem( KEY )

    return choice ? choice === 'dark' : undefined

  }
  catch {

    return undefined

  }

}
