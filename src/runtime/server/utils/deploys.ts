import { getStore } from './store'
import { clearCaches } from './cache'
import { getSettings } from './settings'
import { getGitHubApp, containsCommit } from './github'

/**
 * Drops published values that the running build contains.
 *
 * From then on, the build's own content counts. It can be older text again, when a developer restored it.
 */

export async function forgetDeployed() {

  const app   = getGitHubApp()
  const build = String( getSettings().commit ?? '' )

  if ( !app || !build )
    return

  const { versions } = getStore()

  const contained = await Promise.all( versions.list().map( async version => await containsCommit( app, build, version ) ? [ version ] : [] ))

  if ( !contained.flat().length )
    return

  // The build has the files too. By version, so a value that was published again in the meantime stays

  contained.flat().forEach( versions.forget )

  await clearCaches()

}
