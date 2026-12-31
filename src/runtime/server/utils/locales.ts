/// <reference path="../../virtual.d.ts" />

import { hasDrafts } from './translations'
import { collections } from '#alchemy/collections'
import { getPublishedValues } from './published'
import { findReader } from './readers'
import { findDocument } from './document'
import { translateId, findCollection, getMainCollection } from './collections'

import type { H3Event } from 'h3'
import type { EditableName } from '../../types'

/**
 * Lists the languages in which a page was written, the main one first. A site needs them for `hreflang`, and to
 * mark a text as being in another language.
 *
 * A page that shows the main language, because nobody translated it yet, doesn't count.
 *
 * @param path Address of the page, with or without its language
 */

export async function getEditableLocales( event: H3Event, name: EditableName, path: string ) {

  const { withDrafts } = findReader( event )

  const first      = findCollection( name )
  const main       = getMainCollection( first ) ?? first
  const original   = await findDocument( event, main, withDrafts, path )
  const languages  = collections.filter( item => item.group === main.group && item.locale )

  const found = await Promise.all( languages.map( async collection => {

    const id = original && translateId( original.id, main, collection)

    // A translation that was published since the build has values, but no file yet

    const isStarted = id && ( getPublishedValues({ id, collection: collection.name }).length > 0 || ( withDrafts && hasDrafts({ id, collection: collection.name })))

    return isStarted || await findDocument( event, collection, withDrafts, path ) ? collection.locale : undefined

  }))

  return found.filter(( locale: string | undefined ) => locale !== undefined )

}
