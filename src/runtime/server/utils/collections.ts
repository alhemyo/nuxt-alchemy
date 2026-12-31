/// <reference path="../../virtual.d.ts" />

import { createError } from 'h3'
import { getPagePath } from './page-ids'
import { collections } from '#alchemy/collections'

import type { DocumentRef, EditableCollection } from '../../types'

/** Finds a collection by name, and refuses those the project did not make editable. */

export function getEditableCollection( name: unknown ) {

  const collection = collections.find( item => item.name === name )

  if ( !collection )
    throw createError({ statusCode: 404, message: 'This content is not editable.' })

  return collection

}

/**
 * Finds the collection that holds some content in one language, such as `home_mk` for `home`.
 *
 * Content that is the same in every language ignores the language. An unknown language gets the main one.
 */

export function findCollection( name: unknown, locale?: string ) {

  const languages = collections.filter( item => item.group === name )

  if ( !languages.length )
    return getEditableCollection( name )

  return languages.find( item => item.locale === locale ) ?? languages.find( item => !item.main )!

}

/** Finds the collection in the main language. Missing for that language itself, and for shared content. */

export function getMainCollection({ main }: EditableCollection ) {

  return main ? getEditableCollection( main ) : undefined

}

/**
 * Turns the id of a document into the id of the same document in another language.
 *
 * @returns undefined when the document is not where the project keeps its language
 */

export function translateId( id: string, from: EditableCollection, to: EditableCollection ) {

  const start = `${from.name}/${from.idPrefix ?? ''}`

  return id.startsWith( start ) ? `${to.name}/${to.idPrefix ?? ''}${id.slice( start.length )}` : undefined

}

/** Lists where a page can be, as its address may or may not start with the language: `/mk/about`. */

export function getPagePaths( path: string, { group, locale }: EditableCollection ) {

  if ( !locale )
    return [ path ]

  const locales = collections.filter( item => item.group === group ).map( item => item.locale )
  const [ , first, ...others ] = path.split( '/' )
  const page = locales.includes( first ) ? `/${others.join( '/' )}` : path

  return [ page, page === '/' ? `/${locale}` : `/${locale}${page}` ]

}

/** The address of a page without a language. */

export function getPath({ id, collection }: DocumentRef ) {

  return getPagePaths( getPagePath( id ), getEditableCollection( collection ))[0]!

}
