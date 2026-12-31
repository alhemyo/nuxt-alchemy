import type { Nuxt } from '@nuxt/schema'

/** The part of the settings of an i18n module that says which languages the site has. */

interface I18nSettings {
  locales?:       ( string | { code: string })[]
  defaultLocale?: string
}

/**
 * Finds the languages of the content, the main one first: those of the site, from the settings of its i18n
 * module, unless the project names others for Alchemy.
 */

export function findLocales( nuxt: Nuxt | null | undefined, own?: string[] ) {

  return own ?? readSettings<{ locales?: string[] }>( nuxt, 'alchemy', 'nuxt-alchemy' ).locales ?? findSiteLocales( nuxt )

}

/** Lists the languages of the site, the default one first. Empty without an i18n module. */

export function findSiteLocales( nuxt: Nuxt | null | undefined ) {

  const { locales = [], defaultLocale } = readSettings<I18nSettings>( nuxt, 'i18n', '@nuxtjs/i18n' )

  const codes = locales.map( locale => typeof locale === 'string' ? locale : locale.code )

  // A layer can name the same language again

  return [ ...new Set([ ...defaultLocale && codes.includes( defaultLocale ) ? [ defaultLocale ] : [], ...codes ]) ]

}

/** Names the collections with settings of the site, from the settings of Alchemy. */

export function findSettings( nuxt: Nuxt | null | undefined ) {

  return readSettings<{ settings?: string[] }>( nuxt, 'alchemy', 'nuxt-alchemy' ).settings ?? []

}

/** Reads the settings of a module, which can also stand beside its name in the list of modules. */

function readSettings<T extends object>( nuxt: Nuxt | null | undefined, key: string, name: string ) {

  const options = ( nuxt?.options ?? {}) as unknown as { modules?: unknown[] } & Record<string, T | undefined>
  const beside  = options.modules?.find(( item ): item is [ string, T ] => Array.isArray( item ) && item[0] === name )

  return { ...options[key], ...beside?.[1] } as Partial<T>

}
