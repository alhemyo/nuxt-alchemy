import { computed } from 'vue'
import { createError } from '#imports'
import { useEditableDocument } from './useEditableDocument'

import type { ComputedRef } from 'vue'
import type { SettingsName, SettingsValues } from '../types'

/**
 * Loads values that the whole site uses, such as prices and contact details. They are only read here: editors
 * change them in one place, under "Whole site", and everything calculated from them follows.
 */

export async function useAlchemySettings<K extends SettingsName>( name: K ): Promise<ComputedRef<SettingsValues<K>>> {

  const request  = useEditableDocument( name )
  const settings = computed(() => request.data.value as SettingsValues<K> )

  await request

  if ( !request.data.value )
    throw createError({ statusCode: 500, statusMessage: `The settings "${String( name )}" can't be loaded.` })

  return settings

}
