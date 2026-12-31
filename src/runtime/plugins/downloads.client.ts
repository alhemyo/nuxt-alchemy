import { getUploadedFile } from '../shared/files'
import { useRouter, defineNuxtPlugin } from '#imports'

/** Lets the browser open an uploaded file. A link in a text would otherwise look for a page with this address. */

export default defineNuxtPlugin(() => {

  const router = useRouter()

  router.beforeEach(( to, from ) => {

    // Coming from outside, the file itself would have been there. Trying again would never end.

    if ( !from.matched.length || !getUploadedFile( to.path ))
      return

    window.location.assign( router.resolve( to.fullPath ).href )

    return false

  })

})
