import { createError } from 'h3'
import { getSettings } from './settings'
import { findCollection } from './collections'
import { findDocument, prepareDocument, getEditableDocument } from './document'

import type { H3Event } from 'h3'
import type { SettingsName, SettingsValues } from '../../types'

interface SettingsOptions {
  /** Language of the values, for settings that have several. */
  locale?:     string
  /** Gives editors their drafts too. Leave it out for anything that counts, such as an order. */
  withDrafts?: boolean
}

/**
 * Loads values that the whole site uses, for calculations on the server. Everyone gets what is published, also
 * editors, so a price somebody is still trying out never ends up in an order.
 */

export async function getAlchemySettings<K extends SettingsName>( event: H3Event, name: K, { locale, withDrafts }: SettingsOptions = {}) {

  const collection = findCollection( name, locale )

  if ( !getSettings( event ).settings.includes( collection.name ))
    throw createError({ statusCode: 500, message: `"${String( name )}" isn't in \`alchemy.settings\`.` })

  const main     = findCollection( name )
  const document = withDrafts
    ? await getEditableDocument( event, name, { locale })
    : await prepareDocument({
      collection,
      original:  main === collection ? undefined : await findDocument( event, main, false ),
      published: await findDocument( event, collection, false )
    })

  if ( !document )
    throw createError({ statusCode: 500, message: `The settings "${String( name )}" have no content file.` })

  // Values for calculations, without what the editor needs on a page

  const { $alchemy: _, $generated: __, ...values } = document as Record<string, unknown>

  return values as unknown as SettingsValues<K>

}
