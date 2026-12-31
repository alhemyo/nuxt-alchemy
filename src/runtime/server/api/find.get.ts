import { getEditor } from '../utils/session'
import { findOnSite } from '../utils/find'
import { createError, defineEventHandler, getQuery } from 'h3'
import { MIN_WORDS, MAX_WORDS } from '../../shared/words'

/** Finds words on the whole site, for editors only. */

export default defineEventHandler( event => {

  if ( !getEditor( event ) && !import.meta.dev )
    throw createError({ statusCode: 401, message: 'You are signed out. Sign in again to continue.' })

  const { words } = getQuery( event )

  if ( typeof words !== 'string' || words.trim().length < MIN_WORDS || words.length > MAX_WORDS )
    throw createError({ statusCode: 400, message: `Type ${MIN_WORDS} to ${MAX_WORDS} characters.` })

  return findOnSite( event, words )

})
