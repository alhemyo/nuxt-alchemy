import { SIGN, WORD, WORD_BOX } from '../../shared/logo'
import { getSettings, getSiteOrigin } from './settings'
import { setResponseHeaders } from 'h3'

import type { H3Event } from 'h3'

/** Finds what the site is called, for a page that isn't a part of it. */

export function getSiteName( event: H3Event ) {

  return getSettings( event ).name || new URL( getSiteOrigin( event ) ?? 'http://localhost' ).hostname

}

/**
 * Makes a small page of Alchemy itself. Built on the server, so it works without the site's own app.
 *
 * @param title Text for the tab of the browser
 * @param content HTML, in which everything that isn't written here has gone through `escapeText`
 */

export function renderPlainPage( event: H3Event, title: string, content: string ) {

  setResponseHeaders( event, {
    'content-type':            'text/html; charset=utf-8',
    'x-robots-tag':            'noindex',
    'cache-control':           'private, no-store',
    'content-security-policy': 'default-src \'none\'; style-src \'unsafe-inline\'; form-action \'self\'; frame-ancestors \'none\'; base-uri \'none\''
  })

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${escapeText( title )}</title>
  <style>
    :root { --ink: #1c1a27; --mute: #5d5875; --back: #eceaf4; --red: #b3261e; }
    @media (prefers-color-scheme: dark) { :root { --ink: #f1eff8; --mute: #b7b2c9; --back: #14121c; --red: #ff9189; } }
    * { box-sizing: border-box; }
    body { display: grid; min-height: 100vh; margin: 0; place-items: center; background: var( --back ); color: var( --ink ); font: 16px/1.5 system-ui, sans-serif; }
    main { display: grid; justify-items: center; gap: 44px; width: min( 368px, 100% ); padding: 24px; text-align: center; }
    .logo { display: flex; align-items: center; gap: 11px; }
    .logo svg { display: block; }
    .choices { display: grid; gap: 20px; width: 100%; }
    h1 { margin: 0; font-size: 20px; font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; }
    p { margin: 0; }
    [role=alert] { color: var( --red ); }
    form { margin: 0; }
    .button { display: grid; width: 100%; min-height: 48px; padding: 8px 16px; place-items: center; border: 0; border-radius: 10px; background: #6d5ae6; color: #fff; font: 600 16px/1.4 system-ui, sans-serif; text-decoration: none; cursor: pointer; }
    .button:hover { background: #5b48d6; }
    .back { justify-self: center; color: var( --mute ); font-size: 14px; text-decoration: none; }
    .back:hover { text-decoration: underline; }
    a:focus-visible, button:focus-visible { outline: 2px solid #6d5ae6; outline-offset: 3px; }
  </style>
</head>
<body>
  <main>
    <div class="logo" role="img" aria-label="Alchemy">
      <svg width="52" height="52" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="${SIGN}"/></svg>
      <svg width="172" height="44" viewBox="${WORD_BOX}" fill="currentColor"><path d="${WORD}"/></svg>
    </div>
    <div class="choices">
      ${content}
    </div>
  </main>
</body>
</html>`

}

/** A name or an address can contain signs that HTML would read as its own. */

export function escapeText( text: string ) {

  return text.replace( /[&<>"']/g, sign => `&#${sign.charCodeAt( 0 )};` )

}
