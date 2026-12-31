import { getStore } from '../utils/store'
import { requireEditor } from '../utils/session'
import { createPreviewLink } from '../utils/previews'
import { defineEventHandler } from 'h3'

/** Makes a link that shows the drafts to people who can't sign in. */

export default defineEventHandler( async event => {

  const link = createPreviewLink( requireEditor( event ))

  // Whoever opens it only sees what is stored

  await getStore().save()

  return { link }

})
