import { baseUrl } from './images'
import { watch, createApp } from 'vue'
import { useNuxtApp } from '#imports'
import { loadTimeZone } from './time-zone'
import { hasAssistants } from './assistants'
import { hasUnsent, startUnsent } from './unsent'
import { pageCollections } from './pages'
import { refreshContent, contentVersion } from './content'

import {
  editor,
  settings,
  loginPath,
  languages,
  canPublish,
  definitions
} from './state'

import EditorBar from './EditorBar.vue'

import type { Editor } from '../server/utils/session'
import type { PageCollection, FieldDefinition } from '../types'

/** Shows the editor's bar, outside the site's own app, so a project has nothing to place in its layout. */

export async function startEditor( siteBase: string ) {

  const session = await $fetch<{ editor: Editor | null, canWait: boolean, loginPath: string }>( '/api/_alchemy/session' )

  // In development, content files can be edited without signing in

  if ( !session.editor && !import.meta.dev )
    return

  baseUrl.value = siteBase

  if ( session.editor && session.canWait )
    startUnsent( session.editor.email )

  const schema = await $fetch<{ fields: Record<string, FieldDefinition[]>, settings: string[], canPublish: boolean, hasAssistants: boolean, languages: Record<string, string>, pages: PageCollection[] }>( '/api/_alchemy/fields' )

  editor.value      = session.editor
  settings.value    = schema.settings
  loginPath.value   = session.loginPath
  languages.value   = schema.languages
  canPublish.value  = schema.canPublish
  definitions.value = schema.fields

  hasAssistants.value   = schema.hasAssistants
  pageCollections.value = schema.pages

  // A cached or prerendered page was made for visitors, so its content is loaded again with the drafts. And no
  // page has what still waits in this browser.

  if ( hasUnsent() || session.editor && !document.querySelector( 'meta[name="alchemy-editor"]' ))
    await refreshContent()

  // Nuxt Content loads the page again when a content file changes, so the panels have to follow

  if ( import.meta.dev )
    useNuxtApp().hook( 'app:data:refresh', () => {
      contentVersion.value++
    })

  // Without it, times are shown in the editor's own time zone, which their control says

  const followTimeZone = () => loadTimeZone().catch(() => undefined )

  await followTimeZone()
  watch( contentVersion, followTimeZone )

  const host = document.createElement( 'div' )

  document.body.append( host )
  createApp( EditorBar ).mount( host )

}
