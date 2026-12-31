import { join } from 'node:path'
import { addSeo } from './seo'
import { existsSync } from 'node:fs'
import { tryUseNuxt } from '@nuxt/kit'
import { findLocales, findSettings } from './locales'
import { findPageNames } from './page-names'
import { defineCollection } from '@nuxt/content'
import { addTimeZone, TIME_ZONE_FIELD, findTimeZonePlace } from './time-zone'

import type { JsonSchema } from '../types'
import type { DefinedCollection } from '@nuxt/content'

type Schema = NonNullable<Parameters<typeof defineCollection>[0]['schema']>

/** Markdown pages of one kind, such as news. */

interface PageFolder {
  /** Their files in the main language, such as `news/*.md`. Those of other languages are found by themselves. */
  source:  string
  /** Start of their addresses, when it isn't the name of the folder. */
  prefix?: string
  schema?: Schema
}

interface AlchemyConfig {
  /**
   * Fields of pages, by the name in `useAlchemyPage`, or a folder of Markdown pages. A page that only needs SEO
   * can be left out.
   */
  pages?:       Record<string, Schema | PageFolder>
  /** Texts that belong to no single page, such as a banner. */
  texts?:       Record<string, Schema>
  /** What is the same in every language, as in `defineContentConfig`. */
  collections?: Record<string, DefinedCollection>
}

interface Project {
  names:    string[]
  folder:   string
  locales:  string[]
  settings: string[]
}

/**
 * Takes the place of `defineContentConfig`. Pages and texts are described once, and get their files for each
 * language of the site. Every page that the site loads with `useAlchemyPage` is there, with a title and
 * description for search engines. The settings of the site have a place for its time zone.
 */

export function defineAlchemyConfig({ pages = {}, texts = {}, collections = {} }: AlchemyConfig = {}) {

  const project = readProject()
  const result  = { ...collections }

  /** Finds what the project defined itself under a name, in any language. */

  const findDefined = ( name: string ) => [ name, ...project.locales.map( locale => getCollectionName( name, locale )) ].filter( item => collections[item] )

  for ( const name of new Set([ ...Object.keys( pages ), ...Object.keys( texts ), ...project.names ])) {

    if ( !/^[a-z]\w*$/i.test( name ))
      throw new Error( `[alchemy] "${name}" can't be the name of a page. Use letters and numbers, such as "about" or "howItWorks".` )

    const defined = findDefined( name )
    const places  = [ pages[name] && '`pages`', texts[name] && '`texts`', defined.length && '`collections`' ].filter( Boolean )

    if ( places.length > 1 )
      throw new Error( `[alchemy] "${name}" is in ${places.join( ' and in ' )}. Keep one of them.` )

    // Markdown pages have a title and a description of their own

    for ( const item of defined ) {
      if ( project.names.includes( name ) && collections[item]!.type === 'data' )
        result[item] = withSeo( collections[item]! )
    }

    if ( !defined.length )
      Object.assign( result, texts[name] ? defineTexts( name, texts[name], project ) : definePage( name, pages[name], project ))

  }

  const getTranslations = ( name: string ) => project.locales.map( locale => getCollectionName( name, locale ))

  // Nuxt Content doesn't say which texts are exact times. The module knows, and leaves this out without one.

  const place = findTimeZonePlace( project.settings, result, getTranslations ) ?? findFreeName( result, getTranslations )

  if ( place )
    result[place] = withTimeZone( result[place] ?? define({ type: 'data', source: getFileName( place ) } as Parameters<typeof defineCollection>[0] ))

  return { collections: result }

}

/** Finds a name for settings that only Alchemy needs, where neither the project's content nor its files are. */

function findFreeName( collections: Record<string, DefinedCollection>, getTranslations: ( name: string ) => string[] ) {

  const files = Object.values( collections ).flatMap( item => ( item.source ?? []).map( source => source.include ))

  return [ 'site', 'siteSettings' ].find( name => ![ name, ...getTranslations( name ) ].some( item => collections[item] ) && !files.includes( getFileName( name )))

}

// ---- [ LANGUAGES ]

function definePage( name: string, page: Schema | PageFolder | undefined, project: Project ) {

  if ( page && isFolder( page ))
    return defineFolder( name, page, project )

  return mapValues( defineTexts( name, page, project ), withSeo )

}

/** Defines a file with texts in every language. */

function defineTexts( name: string, schema: Schema | undefined, project: Project ) {

  const file = getFileName( name )

  return defineLanguages( name, file, project, folder => define({ type: 'data', source: folder + file, ...schema && { schema } } as Parameters<typeof defineCollection>[0] ))

}

/** Defines a folder of Markdown pages in every language. All of them have the same addresses, without the language. */

function defineFolder( name: string, { source, prefix, schema }: PageFolder, project: Project ) {

  if ( !source.endsWith( '.md' ) || source.startsWith( '/' ))
    throw new Error( `[alchemy] "${source}" can't be the source of "${name}". Use Markdown files inside the content folder, such as "news/*.md".` )

  const base = getBase( source )

  return defineLanguages( name, base, project, folder => {

    if ( !hasPattern( source ))
      return define({ type: 'page', source: folder + source, ...schema && { schema } })

    // Without a folder of its own, the main language would find the pages of the others too

    const exclude = folder || base ? [] : project.locales.map( locale => `${locale}/**` )

    return define({ type: 'page', source: { include: folder + source, prefix: prefix ?? `/${base}`, exclude }, ...schema && { schema } })

  })

}

/**
 * Makes a collection for each language. The main one keeps its plain name and place, unless it has a folder like
 * the others.
 *
 * @param place Where the content of the main language is, without a folder for the language
 * @param defineOne Gets the folder of a language, such as `mk/`
 */

function defineLanguages( name: string, place: string, { folder, locales }: Project, defineOne: ( folder: string ) => DefinedCollection ) {

  const [ main, ...others ] = locales
  const hasFolder           = Boolean( main && existsSync( join( folder, main )) && !( place && existsSync( join( folder, place ))))

  return Object.fromEntries([
    hasFolder ? [ getCollectionName( name, main! ), defineOne( `${main}/` ) ] : [ name, defineOne( '' ) ],
    ...others.map( locale => [ getCollectionName( name, locale ), defineOne( `${locale}/` ) ])
  ]) as Record<string, DefinedCollection>

}

/**
 * Nuxt Content drops what only Alchemy knows, such as which text is Markdown. In an installed package, the
 * stand-in that keeps it isn't used here (see content.ts).
 */

function define( collection: Parameters<typeof defineCollection>[0] ): DefinedCollection {

  return { ...defineCollection( collection ), originalSchema: collection.schema } as DefinedCollection

}

// ---- [ NAMES AND PLACES ]

/** Tells a folder of pages from the schema of one page. Every schema library marks its schemas like this. */

function isFolder( page: Schema | PageFolder ): page is PageFolder {

  return !( '~standard' in page ) && 'source' in page

}

function hasPattern( source: string ) {

  return /[*{}[\]?!]/.test( source )

}

/** Finds the folder before the first part that stands for several names: `news` for `news/*.md`. */

function getBase( source: string ) {

  if ( !hasPattern( source ))
    return source

  const parts = source.split( '/' )

  return parts.slice( 0, parts.findIndex( hasPattern )).join( '/' )

}

function getCollectionName( name: string, locale: string ) {

  return `${name}_${locale.replaceAll( '-', '_' )}`

}

/** Turns `howItWorks` into `how-it-works.yml`. */

function getFileName( name: string ) {

  return `${name.replace( /([a-z\d])([A-Z])/g, '$1-$2' ).replaceAll( '_', '-' ).toLowerCase()}.yml`

}

function mapValues<T>( values: Record<string, T>, change: ( value: T ) => T ) {

  return Object.fromEntries( Object.entries( values ).map(([ key, value ]) => [ key, change( value ) ]))

}

function withSeo( collection: DefinedCollection ) {

  return withFields( collection, addSeo, { seo: 'json' })

}

function withTimeZone( collection: DefinedCollection ) {

  return withFields( collection, addTimeZone, { [TIME_ZONE_FIELD]: 'string' })

}

/** Adds fields to a copy, because Nuxt Content shares its own parts between collections. */

function withFields( collection: DefinedCollection, add: ( fields: Record<string, JsonSchema> ) => Record<string, JsonSchema>, types: DefinedCollection['fields'] ): DefinedCollection {

  const extendedSchema = structuredClone( collection.extendedSchema )
  const root           = extendedSchema.definitions.__SCHEMA__ as unknown as { properties: Record<string, JsonSchema> }

  root.properties = add( root.properties )

  return { ...collection, extendedSchema, fields: { ...collection.fields, ...types } }

}

/** Both modules read this config while Nuxt starts, so the project's settings are known. */

function readProject(): Project {

  const nuxt = tryUseNuxt()

  return {
    names:    nuxt ? findPageNames( nuxt.options._layers.map( layer => layer.config.srcDir )) : [],
    folder:   nuxt ? join( nuxt.options.rootDir, 'content' ) : '',
    locales:  findLocales( nuxt ),
    settings: findSettings( nuxt )
  }

}
