import { defineNuxtPlugin } from '#imports'

/** Loads the editor for people who signed in, or a note for those with a preview link. For everyone else this is all that runs. */

export default defineNuxtPlugin( nuxtApp => {

  // The server checks the real session. These cookies only avoid asking on every visitor's page.

  const hasCookie = ( name: string ) => document.cookie.split( '; ' ).some( cookie => cookie.replace( '__Host-', '' ).startsWith( `${name}=` ))

  const mayEdit   = hasCookie( 'alchemy-editor' )
  const isPreview = !mayEdit && hasCookie( 'alchemy-previewing' )

  if ( !mayEdit && !isPreview && !import.meta.dev )
    return

  nuxtApp.hook( 'app:mounted', async () => {

    const { baseURL } = nuxtApp.$config.app

    if ( isPreview ) {

      const { startPreview } = await import( '../editor/preview' )
      await startPreview( baseURL )

      return

    }

    const { startEditor } = await import( '../editor/start' )
    await startEditor( baseURL )

  })

})
