import { getHistory } from '../utils/history'
import { requireEditor } from '../utils/session'
import { getQuery, defineEventHandler } from 'h3'

/** Lists the versions of the content, a page at a time. */

export default defineEventHandler( async event => {

  const editor = requireEditor( event )
  const page   = Number( getQuery( event ).page ?? 1 )

  return await getHistory( event, editor, Number.isInteger( page ) && page > 0 ? page : 1 )

})
