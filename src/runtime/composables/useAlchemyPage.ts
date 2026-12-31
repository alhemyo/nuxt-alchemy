import { toValue, computed } from 'vue'
import { trackOwn } from '../shared/shown'
import { useSiteOrigin } from '../shared/site-origin'
import { bindComponents } from '../shared/page-components'
import { isShareImage, getImageSize, getImageAddress } from '../shared/images'
import { useHead, useRouter, useNuxtApp, useSeoMeta, createError, useRuntimeConfig } from '#imports'
import { useEditableDocument } from './useEditableDocument'

import type { PageComponents } from '../shared/page-components'
import type { Ref, ComputedRef, MaybeRefOrGetter } from 'vue'
import type { EditableName, EditableDocument, EditableCollections } from '../types'

interface PageOptions {
  /** Address of the page, for collections that hold more than one, such as `/news/new-oven`. */
  path?:   MaybeRefOrGetter<string | undefined>
  /** Language of the page. With `@nuxtjs/i18n`, this is the current one unless set. */
  locale?: MaybeRefOrGetter<string | undefined>
}

/** What every page has for search engines and shared links, also when the project's schema doesn't say so. */

interface WithSeo {
  seo?: { image?: string | null, title?: string | null, description?: string | null } | null
}

interface AlchemyPage<T extends object> extends PageComponents<T> {
  /** The content of the page. Empty when nothing is found at the address. */
  page:    Ref<EditableDocument<T> & WithSeo | undefined>
  /** Language of the texts, for the `lang` attribute. Only set while the page shows another one, because nobody translated it yet. */
  lang:    ComputedRef<string | undefined>
  /** Languages the page is written in, the main one first. Empty on a site with one language. */
  locales: ComputedRef<string[]>
}

interface PageTexts extends WithSeo {
  title?:       string
  description?: string
}

const SEO_TEXTS = [ 'title', 'description' ] as const

/**
 * Makes a page editable. Its components know the page, so they only need the name of a field.
 *
 * Its title, description and picture for search engines and shared links are applied here. While editors
 * leave them empty, those that the page sets itself stay.
 *
 * @param name Written out, not in a variable: the page's content file is made from it
 */

export async function useAlchemyPage<K extends EditableName>( name: K, options: PageOptions = {}): Promise<AlchemyPage<EditableCollections[K] & object>> {

  type Content = EditableCollections[K] & object

  // Everything before the `await` still belongs to the page that calls this

  const request = useEditableDocument( name, options )
  const page    = request.data as unknown as Ref<EditableDocument<Content> & WithSeo | undefined>

  trackOwn(() => ( page.value as EditableDocument<object> | undefined )?.$alchemy )
  applySeo(() => page.value as PageTexts | undefined )

  const router = useRouter()

  const { $i18n } = useNuxtApp() as { $i18n?: { locale: MaybeRefOrGetter<string> } }

  const locales = computed(() => ( page.value as EditableDocument<object> | undefined )?.$locales ?? [] )

  const lang = computed(() => {
    const locale = toValue( options.locale ) ?? toValue( $i18n?.locale )
    return !locale || locales.value.includes( locale ) ? undefined : locales.value[0]
  })

  const result = { page, lang, locales, ...bindComponents<Content>( page ) }

  await request

  // A link in the site's code can have the old address of a page. The server sends everyone else there.

  const { movedTo } = ( request.error.value?.data as { data?: { movedTo?: string } } | undefined )?.data ?? {}

  if ( import.meta.client && movedTo ) {

    const { hash, path, query } = router.currentRoute.value

    await router.replace({ hash, query, path: path.replace( /[^/]+(?=\/?$)/, movedTo.split( '/' ).at( -1 )! ) })

    // This page gives way to the other one, and must not say that nothing is here

    await new Promise(() => {})

  }

  // A page that doesn't exist is up to the site. Anything else must not look like one to search engines.

  if ( request.error.value && request.error.value.statusCode !== 404 )
    throw createError({ statusCode: 500, statusMessage: 'The page can\'t be loaded.', fatal: true })

  return result

}

function applySeo( getPage: () => PageTexts | undefined ) {

  // A Markdown page repeats its own title and description here, unless someone wrote others

  const written = computed(() => {
    const page = getPage()
    return Object.fromEntries( SEO_TEXTS.map( key => [ key, page?.seo?.[key] === page?.[key] ? undefined : page?.seo?.[key] || undefined ])) as Pick<PageTexts, 'title' | 'description'>
  })

  const title       = () => written.value.title
  const description = () => written.value.description

  useHead({ title }, { tagPriority: 'high' })
  useSeoMeta({ ogTitle: title, twitterTitle: title, description, ogDescription: description, twitterDescription: description }, { tagPriority: 'high' })

  applyPicture(() => getPage()?.seo?.image || undefined )

  // What a page has when neither an editor nor its code says anything

  useHead({ title: () => getPage()?.title }, { tagPriority: 'low' })
  useSeoMeta({ description: () => getPage()?.description }, { tagPriority: 'low' })

}

function applyPicture( getPath: () => string | undefined ) {

  const { app } = useRuntimeConfig()
  const origin  = useSiteOrigin()

  // Apps that show a shared link need the whole address

  const address = () => {
    const path = getPath()
    return path && new URL( getImageAddress( path, app.baseURL ), origin.value ).href
  }

  const size = () => getImageSize( getPath() ?? '' )

  useSeoMeta({
    ogImage:       address,
    ogImageType:   () => isShareImage( getPath() ?? '' ) ? 'image/jpeg' : undefined,
    ogImageWidth:  () => size()?.width,
    ogImageHeight: () => size()?.height,
    twitterCard:   () => getPath() ? 'summary_large_image' : undefined,
    twitterImage:  address
  }, { tagPriority: 'high' })

}
