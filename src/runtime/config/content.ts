import { defineCollection as defineContentCollection } from '#alchemy/nuxt-content'

import type { DefinedCollection } from '@nuxt/content'

export interface DefinedCollectionWithSchema extends DefinedCollection {
  /** The schema as the project wrote it, before Nuxt Content converts it. */
  originalSchema?: unknown
}

// Everything else a content config may import stays the same

export * from '#alchemy/nuxt-content'

/** Stands in for Nuxt Content's function of the same name while Alchemy reads the content config. */

export function defineCollection( collection: Parameters<typeof defineContentCollection>[0] ): DefinedCollectionWithSchema {

  return { ...defineContentCollection( collection ), originalSchema: collection.schema }

}
