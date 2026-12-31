import { getEditableDocuments } from '../utils/documents'
import { getQuery, createError, defineEventHandler } from 'h3'

import type { ListOrder, EditableName } from '../../types'

/** Serves a list of documents to `useEditableDocuments`. */

export default defineEventHandler( event => {

  const { limit, order, locale, withText, collection } = getQuery( event )

  const count = limit === undefined ? undefined : Number( limit )

  if ( count !== undefined && ( !Number.isInteger( count ) || count < 1 ))
    throw createError({ statusCode: 400, message: 'The limit of a list must be a whole number above zero.' })

  return getEditableDocuments( event, String( collection ) as EditableName, {
    limit:    count,
    order:    typeof order === 'string' ? readOrder( order ) : undefined,
    locale:   typeof locale === 'string' ? locale : undefined,
    withText: withText === 'true'
  })

})

/** Reads an order such as `date:desc,title:asc`. */

function readOrder( order: string ) {

  return Object.fromEntries( order.split( ',' ).map( part => part.split( ':' ))) as ListOrder<unknown>

}
