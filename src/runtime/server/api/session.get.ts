import { getStore } from '../utils/store'
import { getSettings } from '../utils/settings'
import { getEditor, clearSessionCookies } from '../utils/session'
import { setResponseHeader, defineEventHandler } from 'h3'

/** Tells the editor's bar who is signed in. */

export default defineEventHandler( event => {

  const editor = getEditor( event )

  setResponseHeader( event, 'cache-control', 'private, no-store' )

  // An ended session leaves cookies behind, which would keep loading the editor for nothing

  if ( !editor )
    clearSessionCookies( event )

  return { editor: editor ?? null, canWait: Boolean( editor && getStore().memory ), loginPath: getSettings( event ).loginPath }

})
