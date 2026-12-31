import { toValue, computed } from 'vue'
import { useFetch, useNuxtApp } from '#imports'

import type { MaybeRefOrGetter } from 'vue'
import type { EditableName, EditableDocument, EditableCollections } from '../types'

interface DocumentOptions {
  /** Page path, for collections that hold more than one document. */
  path?:   MaybeRefOrGetter<string | undefined>
  /** Language of the page. With `@nuxtjs/i18n`, this is the current one unless set. */
  locale?: MaybeRefOrGetter<string | undefined>
}

/**
 * Loads a document that can be edited on the page.
 *
 * Always asks the server. After the first page, Nuxt Content's own `queryCollection` runs in the
 * browser on a copy from the last build, which knows nothing about newer changes.
 */

export function useEditableDocument<K extends EditableName>( collection: MaybeRefOrGetter<K>, options: DocumentOptions = {}) {

  const { $i18n } = useNuxtApp() as { $i18n?: { locale: MaybeRefOrGetter<string> } }

  const query = computed(() => ({
    path:       toValue( options.path ),
    locale:     toValue( options.locale ) ?? toValue( $i18n?.locale ),
    collection: toValue( collection )
  }))

  return useFetch<EditableDocument<EditableCollections[K]>>( '/api/_alchemy/document', {
    // Saving changes the document in place, and everything calculated from it has to notice

    deep: true,
    key:  computed(() => `alchemy:${String( query.value.collection )}:${query.value.locale ?? ''}:${query.value.path ?? ''}` ),
    query
  })

}
