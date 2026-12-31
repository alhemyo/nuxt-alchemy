import { toValue, computed } from 'vue'
import { useFetch, useNuxtApp } from '#imports'

import type { MaybeRefOrGetter } from 'vue'

import type {
  ListOrder,
  EditableName,
  EditableDocument,
  EditableCollections
} from '../types'

interface ListOptions<T> {
  /** Fields to sort by, the most important one first: `{ date: 'desc' }`. */
  order?:    MaybeRefOrGetter<ListOrder<T> | undefined>
  /** The most documents to load. */
  limit?:    MaybeRefOrGetter<number | undefined>
  /** Language of the page. With `@nuxtjs/i18n`, this is the current one unless set. */
  locale?:   MaybeRefOrGetter<string | undefined>
  /** Whether to load the text of each page too. */
  withText?: boolean
}

/**
 * Loads a list of documents, such as all news, each of which can be edited on the page.
 *
 * Unlike `queryCollection`, it knows pages that were published since the last build, and shows editors
 * their drafts.
 */

export function useEditableDocuments<K extends EditableName>( collection: MaybeRefOrGetter<K>, options: ListOptions<EditableCollections[K]> = {}) {

  const { $i18n } = useNuxtApp() as { $i18n?: { locale: MaybeRefOrGetter<string> } }

  const query = computed(() => ({
    limit:      toValue( options.limit ),
    order:      writeOrder( toValue( options.order )),
    locale:     toValue( options.locale ) ?? toValue( $i18n?.locale ),
    withText:   options.withText ? 'true' : undefined,
    collection: toValue( collection )
  }))

  return useFetch<EditableDocument<EditableCollections[K]>[]>( '/api/_alchemy/documents', {
    deep: true,
    key:  computed(() => `alchemy-list:${JSON.stringify( query.value )}` ),
    query
  })

}

function writeOrder( order: object | undefined ) {

  return order && Object.entries( order ).map(([ field, direction ]) => `${field}:${direction}` ).join( ',' )

}
