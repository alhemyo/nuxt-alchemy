import { posix } from 'node:path'
import { getFieldDefinitions } from './runtime/server/utils/definitions'

import type { EditableCollection } from './runtime/types'
import type { DefinedCollectionWithSchema } from './runtime/config/content'

/** Tells how a collection belongs to others with the same content. Empty for content without languages. */

export type LanguageInfo = Pick<EditableCollection, 'main' | 'group' | 'locale' | 'idPrefix'>

type Definitions = Record<string, DefinedCollectionWithSchema>

/**
 * Finds the collections behind the names in the settings: `home` stands for `home_en` and `home_mk`.
 *
 * The main language may also use the plain name, so a site can add a language without moving its files.
 *
 * @param locales Languages of the site, the main one first
 */

export function findLanguages( names: string[], definitions: Definitions, locales: string[] ) {

  const result = new Map<string, LanguageInfo>()

  for ( const group of names ) {

    const translated = locales.map( locale => `${group}_${locale.replaceAll( '-', '_' )}` )

    if ( !translated.some( name => definitions[name] )) {

      result.set( group, {})
      continue

    }

    const [ first, ...others ] = translated
    const main                 = definitions[first!] ? first! : group

    for ( const [ index, name ] of [ main, ...others ].entries()) {

      const locale = locales[index]!

      if ( !definitions[name] )
        throw new Error( `[alchemy] "${group}" has no collection for "${locale}". Add "${index ? name : first}" to content.config.ts, or describe "${group}" once in \`defineAlchemyConfig\`.` )

      result.set( name, {
        group,
        locale,
        idPrefix: getIdPrefix( definitions[name], locale ),
        ...index && { main }
      })

    }

    checkFiles( definitions[main]!, locales[0]!, others.map(( name, index ) => ({ name, locale: locales[index + 1]!, definition: definitions[name]! })))

  }

  return result

}

/** Reads whether the ids of a collection start with its language. The project can leave it out with `prefix`. */

function getIdPrefix( definition: DefinedCollectionWithSchema, locale: string ) {

  const { prefix = '', include = '' } = definition.source?.[0] ?? {}

  // A pattern has its folder in the prefix. A single file has it in its path.

  const start = posix.join( '/', prefix, include.includes( '*' ) ? '' : include )

  return start.split( '/' )[1] === locale ? `${locale}/` : ''

}

/** Refuses folders that don't match, because a page then can't be found in the other languages. */

function checkFiles( main: DefinedCollectionWithSchema, mainLocale: string, others: { name: string, locale: string, definition: DefinedCollectionWithSchema }[] ) {

  const patterns = getPatterns( main ).map( pattern => pattern.replace( new RegExp( `^${mainLocale}/` ), '' ))

  for ( const { name, locale, definition } of others ) {

    const expected = patterns.map( pattern => posix.join( locale, pattern ))

    if ( expected.sort().join() !== getPatterns( definition ).sort().join())
      throw new Error( `[alchemy] The files of "${name}" must be in the same places as in the main language: ${expected.map( pattern => `"${pattern}"` ).join( ', ' )}.` )

  }

}

function getPatterns( definition: DefinedCollectionWithSchema ) {

  return ( definition.source ?? [] ).map( source => source.include )

}

/** Finds fields that only some languages have. Rules such as the longest text may differ. */

export function findDifferences( collections: EditableCollection[] ) {

  return collections.filter( collection => {
    const main = collections.find( item => item.name === collection.main )
    return main && describe( main ) !== describe( collection )
  })

}

function describe({ schema }: EditableCollection ) {

  return getFieldDefinitions( schema )
    .flatMap(({ kind, field, fields = [] }) => [ `${field}:${kind}`, ...fields.map( item => `${field}.${item.field}:${item.kind}` ) ])
    .sort()
    .join()

}
