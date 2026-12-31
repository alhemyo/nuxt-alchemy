import { promisify } from 'node:util'
import { execFile } from 'node:child_process'

/** Values that were published earlier are usually in one of these, so a site needn't ask GitHub about them. */

const COUNT = 20

/**
 * Finds the commit a build is made from, and those before it.
 *
 * @returns the newest first. Nothing without Git, such as in a container that only gets the files
 */

export async function findCommits( folder: string ) {

  try {

    const { stdout } = await promisify( execFile )( 'git', [ 'rev-list', '-n', String( COUNT ), 'HEAD' ], { cwd: folder })

    return stdout.trim().split( '\n' ).filter( Boolean )

  }
  catch {

    return []

  }

}
