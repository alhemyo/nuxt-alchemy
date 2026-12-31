import { getEditor } from '../utils/session'
import { getGitHubApp } from '../utils/github'
import { collections } from '#alchemy/collections'
import { getSettings } from '../utils/settings'
import { getPagePath, getNewPageId } from '../utils/page-ids'
import { getPagePaths } from '../utils/collections'
import { describeNewPage, getFieldDefinitions } from '../utils/definitions'
import { createError, defineEventHandler } from 'h3'

/** Tells the editor which control each field needs, and which collections the settings panel shows. */

export default defineEventHandler( event => {

  if ( !getEditor( event ) && !import.meta.dev )
    throw createError({ statusCode: 401, message: 'You are signed out. Sign in again to continue.' })

  const { settings, assistants } = getSettings( event )

  return {
    settings,
    hasAssistants: Boolean( assistants ),
    canPublish: Boolean( getGitHubApp( event )),
    pages: collections.filter( item => item.hasPages && !item.main ).map( collection => {
      const { fields, unfillable } = describeNewPage( collection.schema )
      const [ path ]               = getPagePaths( getPagePath( getNewPageId( collection, 'new' )! ), collection )
      return { fields, name: collection.name, group: collection.group ?? collection.name, folder: path!.replace( /new$/, '' ), canCreate: !unfillable.length }
    }),
    languages: Object.fromEntries( collections.flatMap(({ name, locale }) => locale ? [[ name, locale ]] : [] )),
    fields: Object.fromEntries( collections.map(({ name, schema }) => [ name, getFieldDefinitions( schema ) ]))
  }

})
