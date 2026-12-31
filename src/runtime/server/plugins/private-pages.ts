import { useRuntimeConfig } from '#imports'
import { defineNitroPlugin } from 'nitropack/runtime'
import { hasPreview, hasPreviewCookie } from '../utils/previews'
import { getEditor, hasSessionCookie } from '../utils/session'
import { setResponseHeader, removeResponseHeader } from 'h3'

/** Keeps everything with drafts in it out of shared caches. */

export default defineNitroPlugin( nitroApp => {

  // Tells the browser that this page already contains the drafts. A cached or prerendered page has no
  // such mark, because it was rendered without cookies, and its content is then loaded again.

  nitroApp.hooks.hook( 'render:html', ( html, { event }) => {

    if ( getEditor( event ))
      html.head.push( '<meta name="alchemy-editor">' )
    else if ( hasPreview( event ))
      html.head.push( '<meta name="alchemy-preview">' )

  })

  // Runs last, so it wins over cache headers set by the project

  nitroApp.hooks.hook( 'beforeResponse', event => {

    const isAsset = event.path.startsWith( useRuntimeConfig().app.buildAssetsDir )

    if ( isAsset || !( hasSessionCookie( event ) || hasPreviewCookie( event )) || event.node.res.headersSent )
      return

    setResponseHeader( event, 'cache-control', 'private, no-store' )
    removeResponseHeader( event, 'cdn-cache-control' )
    removeResponseHeader( event, 'surrogate-control' )

  })

})
