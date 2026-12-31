import { getSettings } from '../utils/settings'
import { forgetDeployed } from '../utils/deploys'
import { defineNitroPlugin } from 'nitropack/runtime'

const RETRY = 60_000

/** Checks once per start which publications are in this build. Visitors never wait for it. */

export default defineNitroPlugin(() => {

  // Drafts on GitHub are checked whenever they are loaded

  if ( !import.meta.prerender && getSettings().drafts !== 'github' )
    check()

})

async function check() {

  try {

    await forgetDeployed()

  }
  catch ( error ) {

    // Until GitHub answers, the site keeps showing what was published

    console.error( `[alchemy] Could not check what this build contains: ${( error as Error ).message}` )
    setTimeout( check, RETRY ).unref()

  }

}
