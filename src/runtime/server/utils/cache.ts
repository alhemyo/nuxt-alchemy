import { useStorage } from 'nitropack/runtime'

const LATE_RENDERS = 10_000

/** Forgets cached pages and responses, which still hold the old content. */

export async function clearCaches() {

  await removeCached()

  // A page that was being rendered just now can still be stored with the old content

  setTimeout( removeCached, LATE_RENDERS ).unref()

}

async function removeCached() {

  try {

    // `clear` skips storage without a mount of its own, which is where Nitro caches by default

    const storage = useStorage( 'cache:nitro' )
    const keys    = await storage.getKeys()

    await Promise.all( keys.map( key => storage.removeItem( key )))

  }
  catch ( error ) {

    // The content itself is right. Cached pages follow when their time is up.

    console.error( `[alchemy] Could not clear the cache: ${( error as Error ).message}` )

  }

}
