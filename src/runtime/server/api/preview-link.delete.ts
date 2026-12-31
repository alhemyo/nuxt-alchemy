import { getStore } from '../utils/store'
import { requireEditor } from '../utils/session'
import { defineEventHandler } from 'h3'
import { withdrawPreviewLink } from '../utils/previews'

/** Ends an editor's preview link, for everyone who has it. */

export default defineEventHandler( async event => {

  withdrawPreviewLink( requireEditor( event ))

  await getStore().save()

  return { link: null }

})
