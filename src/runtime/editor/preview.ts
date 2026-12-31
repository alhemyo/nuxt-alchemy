import { createApp } from 'vue'
import { refreshNuxtData } from '#imports'

import PreviewNote from './PreviewNote.vue'

/** Shows the drafts to someone with a preview link, with a note that says so. Nothing of the editor is loaded. */

export async function startPreview( siteBase: string ) {

  const { isPreview } = await $fetch<{ isPreview: boolean }>( '/api/_alchemy/preview' )

  if ( !isPreview )
    return

  // A cached or prerendered page was made for visitors, so its content is loaded again with the drafts

  if ( !document.querySelector( 'meta[name="alchemy-preview"]' ))
    await refreshNuxtData().catch(() => undefined )

  const host = document.createElement( 'div' )

  document.body.append( host )
  createApp( PreviewNote, { home: siteBase }).mount( host )

}
