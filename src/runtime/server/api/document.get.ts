import { getQuery, createError, defineEventHandler } from 'h3'
import { findCollection } from '../utils/collections'
import { findNewAddress } from '../utils/redirects'
import { getEditableLocales } from '../utils/locales'
import { getEditableDocument } from '../utils/document'

import type { EditableName } from '../../types'

/** Serves an editable document to `useEditableDocument`. */

export default defineEventHandler( async event => {

  const { path, locale, collection } = getQuery( event )

  const name    = String( collection ) as EditableName
  const address = typeof path === 'string' ? path : undefined

  const document = await getEditableDocument( event, name, { path: address, locale: typeof locale === 'string' ? locale : undefined })

  // The browser goes on to the new address of a page that moved

  if ( !document )
    throw createError({ statusCode: 404, message: 'Content not found.', data: { movedTo: address && await findNewAddress( event, address ) } })

  const { locale: language } = findCollection( name )

  return language ? { ...document as object, $locales: await getEditableLocales( event, name, address ?? '' ) } : document

})
