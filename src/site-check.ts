import { ADDRESS } from './cli/address'
import { checkRunningSite } from './cli/check'
import { addDevServerHandler } from '@nuxt/kit'
import { getQuery, defineEventHandler } from 'h3'

import type { CheckGroup } from './runtime/types'

/** GitHub, Google and the live site aren't asked again on every page. */

const FRESH = 5 * 60 * 1000

/**
 * Answers the bar while someone develops the site. It runs beside the site and not in it, so nothing of it is
 * ever part of a build.
 *
 * @param notices What Alchemy says while the site starts. More may still be added.
 */

export function addSiteCheck( folder: string, notices: string[] ) {

  let last: { time: number, groups: Promise<CheckGroup[]> } | undefined

  addDevServerHandler({
    route:   '/api/_alchemy/site-check',
    handler: defineEventHandler( async event => {

      if ( !last || getQuery( event ).again || Date.now() - last.time > FRESH )
        last = { time: Date.now(), groups: checkRunningSite({ folder, notices, address: ADDRESS }) }

      const { groups } = last

      // What failed once may work the next time

      groups.catch(() => last = undefined )

      return await groups

    })
  })

}
