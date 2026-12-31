import { findTodo } from '../utils/todo'
import { getEditor } from '../utils/session'
import { createError, defineEventHandler } from 'h3'

/** Lists what is left to do on the site, for editors only. */

export default defineEventHandler( event => {

  if ( !getEditor( event ) && !import.meta.dev )
    throw createError({ statusCode: 401, message: 'You are signed out. Sign in again to continue.' })

  return findTodo( event )

})
