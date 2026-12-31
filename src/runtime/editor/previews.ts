import { ref } from 'vue'
import { baseUrl } from './images'
import { loginPath } from './state'
import { sendUnsent } from './unsent'

import type { PreviewLink } from '../types'

const ADDRESS = '/api/_alchemy/preview-link'

/** The link that shows the drafts to people who can't sign in, while there is one. */

export const previewLink = ref<PreviewLink | null>( null )

export async function loadPreviewLink() {

  await request( 'GET' )

}

export async function createPreviewLink() {

  // Whoever opens it only sees what the server has

  await sendUnsent()
  await request( 'POST' )

}

/** Ends the link, also for those who opened it before. */

export async function withdrawPreviewLink() {

  await request( 'DELETE' )

}

async function request( method: 'GET' | 'POST' | 'DELETE' ) {

  previewLink.value = ( await $fetch<{ link: PreviewLink | null }>( ADDRESS, { method })).link

}

/** Writes the whole address. It opens the page that the editor is on. */

export function getPreviewAddress({ key }: PreviewLink ) {

  const { origin, search, pathname } = window.location

  return `${origin}${baseUrl.value.replace( /\/$/, '' )}${loginPath.value}/preview?${new URLSearchParams({ key, to: pathname + search })}`

}
