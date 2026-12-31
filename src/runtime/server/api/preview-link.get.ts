import { requireEditor } from '../utils/session'
import { getPreviewLink } from '../utils/previews'
import { defineEventHandler } from 'h3'

/** Finds the preview link that an editor shares now. */

export default defineEventHandler( event => ({ link: getPreviewLink( requireEditor( event )) }))
