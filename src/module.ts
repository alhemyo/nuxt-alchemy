import { hasTitle, findGenerated } from './titles'
import { loadConfig } from 'c12'
import { findPageRoutes } from './page-routes'
import { findCommits } from './commit'
import { addSiteCheck } from './site-check'
import { addPageFields, addSeoFields, addTimeZoneField, getFieldRules } from './schema'
import { markOwnComputer } from './own-computer'
import { createPageFiles } from './page-files'
import { getNewPageId } from './runtime/server/utils/page-ids'
import { getDocumentId } from './runtime/server/utils/locations'
import { findDownloads, findImageFiles, findNamedImages } from './runtime/shared/image-files'
import { pathToFileURL } from 'node:url'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, relative, resolve as resolvePath } from 'node:path'
import { hasMoments, TIME_ZONE_FIELD } from './runtime/config/time-zone'
import { writeTimeZone, findSettingsFile, hasTimeZoneValue } from './time-zone-file'
import { findPageNames, readPageNames } from './runtime/config/page-names'
import { findLanguages, findDifferences } from './languages'
import { findLocales, findSiteLocales } from './runtime/config/locales'
import { describePlaceholders } from './placeholders'
import { readYaml } from './runtime/server/utils/yaml'
import { isTimeZone } from './runtime/shared/dates'
import { hasOwnSeo } from './runtime/server/utils/page-seo'
import { describeNewPage } from './runtime/server/utils/definitions'

import {
  addPlugin,
  addTemplate,
  addImports,
  useLogger,
  addComponent,
  resolveModule,
  tryResolveModule,
  createResolver,
  addServerHandler,
  addServerPlugin,
  addServerImports,
  addServerTemplate,
  addTypeTemplate,
  defineNuxtModule
} from '@nuxt/kit'

import type { GitHubApp } from './runtime/server/utils/github'
import type { Nuxt, NuxtHooks } from '@nuxt/schema'
import type { EditableCollection } from './runtime/types'
import type { DefinedCollectionWithSchema } from './runtime/config/content'

export interface ModuleOptions {
  /** What the site is called. Editors see it when they sign in. Without it, they see its address. */
  name?:         string
  /** Where editors publish to. The app's id and key come from environment variables. */
  github?:       Partial<Pick<GitHubApp, 'branch' | 'folder' | 'repository'>>
  /**
   * Where changes are kept until they are published. With `github`, the default, in the site's own repository,
   * encrypted, which works on every host. With `database` in a small file next to the site, which is faster and
   * needs a disk that survives deploys. In development it is that file, unless this says `github`.
   */
  drafts?:       'github' | 'database'
  /** Languages of the content, the main one first. Only needed when they aren't those of the i18n module. */
  locales?:      string[]
  /** Folder for uploaded files such as PDFs, inside the project's public folder. */
  files:         string
  /** Folder for uploaded images, inside the project's public folder. */
  images:        string
  /** Names of other collections that may be loaded and edited. Pages with `useAlchemyPage` are found by themselves. */
  collections:   string[]
  /** Collections of Markdown files where editors can add, copy and delete pages, such as `[ 'news' ]`. */
  pages:         string[]
  /** Collections of shared values, such as opening dates, shown under "Whole site" in the settings. */
  settings:      string[]
  /**
   * Lets editors connect an assistant they already use, such as Claude, to read the content and change it as drafts.
   * It can't publish. The company behind it receives what it reads, drafts included.
   */
  assistants:    boolean
  /** Address of the sign-in page for editors. */
  loginPath:     string
  /**
   * How texts mark what is still to be filled in, such as `[ 'TODO', 'Lorem ipsum' ]`. Editors find them under
   * "To do". Without it, these are words in capitals between square brackets. `false` turns it off.
   */
  placeholders?: false | ( string | RegExp )[]
}

type Manifest = Parameters<NuxtHooks['build:manifest']>[0]

interface ContentConfig {
  collections: Record<string, DefinedCollectionWithSchema>
}

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name:          'nuxt-alchemy',
    configKey:     'alchemy',
    compatibility: { nuxt: '>=4.0.0' }
  },
  defaults: {
    pages:       [],
    files:       'files',
    images:      'images',
    settings:    [],
    loginPath:   '/alchemy',
    assistants:  false,
    collections: []
  },
  async setup( options, nuxt ) {

    const logger   = useLogger( 'alchemy' )
    const resolver = createResolver( import.meta.url )

    // `npx nuxt-alchemy check` shows these itself

    const { alchemyNotice } = nuxt.options as { alchemyNotice?: ( text: string ) => void }

    const notices: string[] = []

    const warn = ( text: string ) => {
      notices.push( text )
      return alchemyNotice ? alchemyNotice( text ) : logger.warn( text )
    }

    // Settings and pages are editable too, without having to be named twice

    const folders = nuxt.options._layers.map( layer => layer.config.srcDir )

    // Preparing Alchemy itself runs it on its own folder, where code and tests only look like pages

    const isOwnFolder = nuxt.options.rootDir === resolver.resolve( '..' )
    const pageNames   = isOwnFolder ? [] : findPageNames( folders )
    const locales   = findLocales( nuxt, options.locales )
    const names     = [ ...new Set([ ...pageNames, ...options.collections, ...options.settings, ...options.pages ]) ]

    if ( !pageNames.length && !isOwnFolder )
      warn( 'No page is editable yet. Load a page with `useAlchemyPage( \'home\' )`.' )

    const siteLocales = findSiteLocales( nuxt )

    for ( const locale of siteLocales.length ? locales.filter( item => !siteLocales.includes( item )) : [] )
      warn( `The site has no language "${locale}", which \`alchemy.locales\` names. It has ${siteLocales.map( item => `"${item}"` ).join( ', ' )}.` )

    // The project's own content config is the single source for schemas and file locations

    const definitions = await loadCollections( nuxt.options.rootDir, resolver.resolve( './runtime/config/content' ))

    const getNames   = ( name: string ) => [ name, ...locales.map( locale => `${name}_${locale.replaceAll( '-', '_' )}` ) ]
    const isPageName = ( name: string ) => pageNames.some( item => getNames( item ).includes( name ))

    for ( const name of pageNames ) {
      if ( !getNames( name ).some( item => definitions[item] ))
        throw new Error( `[alchemy] The page "${name}" has no content. Use \`defineAlchemyConfig\` from "nuxt-alchemy/content" in content.config.ts.` )
    }

    // Without a place for them, the title and description for search engines would get lost

    for ( const [ name, item ] of Object.entries( definitions )) {
      if ( item.type === 'data' && isPageName( name ) && !hasSeo( item ))
        throw new Error( `[alchemy] The page "${name}" has no place for its title and description. Use \`defineAlchemyConfig\` from "nuxt-alchemy/content" in content.config.ts.` )
    }

    const zonePlace   = Object.keys( definitions ).find( name => hasTimeZone( definitions[name]! ))
    const languages   = findLanguages([ ...new Set([ ...names, ...zonePlace ? [ zonePlace ] : [] ]) ], definitions, locales )
    const described   = [ ...languages ].map(([ name, language ]) => ({
      ...describeCollection( name, definitions[name], nuxt.options, pageNames.includes( language.group ?? name ), warn ),
      ...language,
      ...pageNames.includes( language.group ?? name ) && { isPage: true },
      ...options.pages.includes( language.group ?? name ) && { hasPages: true }
    }))

    // Without exact times, a time zone would be a setting that does nothing

    const hasExactTimes = described.some( item => hasMoments( item.schema ))

    // The project doesn't have to name settings that Alchemy made itself

    const settings = [ ...new Set([ ...options.settings, ...hasExactTimes && zonePlace ? [ zonePlace ] : [] ]) ]

    const editable = described
      .filter( item => item.name !== zonePlace || hasExactTimes || names.includes( item.name ))
      .map( item => hasExactTimes && item.name === zonePlace ? { ...item, schema: addTimeZoneField( item.schema ) } : item )

    for ( const collection of editable.filter( item => item.hasPages )) {

      if ( !getNewPageId( collection, 'new' ))
        throw new Error( `[alchemy] Editors can't add pages to "${collection.name}". It needs type "page" and a source for several Markdown files, such as "news/*.md".` )

      const missing = collection.main ? [] : describeNewPage( collection.schema ).unfillable

      if ( missing.length )
        warn( `Editors can't add pages to "${collection.name}", because they can't fill in: ${missing.join( ', ' )}. Make it optional, or give it a default.` )

    }

    // A new page starts with an empty file, and one more page in the code needs a place of its own

    if ( nuxt.options.dev ) {

      for ( const file of createPageFiles( nuxt.options.rootDir, editable ))
        logger.info( `Created ${file}` )

      nuxt.hook( 'builder:watch', ( _, path ) => {
        const file = resolvePath( nuxt.options.srcDir, path )
        if ( existsSync( file ) && /\.(vue|[jt]sx?)$/.test( file ) && readPageNames( readFileSync( file, 'utf8' )).some( name => !pageNames.includes( name )))
          return nuxt.callHook( 'restart', { hard: true })
      })

    }

    for ( const { name, main } of findDifferences( editable ))
      warn( `"${name}" and "${main}" don't have the same fields. Use one schema for both, or some translations are never asked for.` )

    // An exact time means nothing without the time zone it was entered in

    const { timeZone } = options as { timeZone?: string }

    if ( hasExactTimes && !zonePlace )
      warn( 'The time zone of the site has no place, so editors enter times in their own. Use `defineAlchemyConfig` from "nuxt-alchemy/content" in content.config.ts.' )

    const zoneFile = hasExactTimes && zonePlace ? findSettingsFile( editable.find( item => item.name === zonePlace )! ) : undefined

    if ( zoneFile && !hasTimeZoneValue( nuxt.options.rootDir, zoneFile )) {

      // The developer sees it in Git, and editors can change it

      const zone = timeZone && isTimeZone( timeZone ) ? timeZone : Intl.DateTimeFormat().resolvedOptions().timeZone

      if ( nuxt.options.dev && writeTimeZone( nuxt.options.rootDir, zoneFile, zone ))
        logger.info( `The time zone of the site is now ${zone}. Change it in ${zoneFile}, or on the site under "Whole site".` )
      else
        warn( `The site has no time zone yet. Start it once with \`nuxt dev\`, or add \`timeZone: ${zone}\` to ${zoneFile}.` )

    }

    if ( timeZone )
      warn( `The time zone moved from nuxt.config.ts to ${zoneFile ?? 'the settings of the site'}. Remove \`alchemy.timeZone\`.` )

    addServerTemplate({
      filename:    '#alchemy/collections',
      getContents: () => `export const collections = ${JSON.stringify( editable )}`
    })

    addServerTemplate({
      filename:    '#alchemy/placeholders',
      getContents: () => `export const placeholders = ${JSON.stringify( describePlaceholders( options.placeholders ))}`
    })

    for ( const name of [ 'files', 'images' ] as const ) {

      if ( !/^[\w-]+(\/[\w-]+)*$/.test( options[name] ))
        throw new Error( `[alchemy] "${options[name]}" can't be a folder for ${name}. Use a name such as "${name}".` )

    }

    const publicFolder = resolvePath( nuxt.options.rootDir, nuxt.options.dir.public )
    const publicPath   = relative( nuxt.options.rootDir, publicFolder ).replaceAll( '\\', '/' )

    // What Alchemy can't see into may show an upload too: code, and content that editors can't change

    const visible = editable.filter( item => item.isPage || settings.includes( item.group ?? item.name ))

    const isVisible = ( file: string ) => visible.some( item => item.sources.some( source => {
      const path = relative( resolvePath( nuxt.options.rootDir, source.folder ), file ).replaceAll( '\\', '/' )
      return !path.startsWith( '../' ) && getDocumentId( path, item.name, source ) !== undefined
    }))

    addServerTemplate({
      filename:    '#alchemy/images',
      getContents: () => `export const images = ${JSON.stringify({
        path:         `/${options.images}`,
        fixed:        [ ...new Set( nuxt.options._layers.flatMap( layer => findNamedImages( layer.cwd, isVisible ))) ],
        files:        nuxt.options.dev ? [] : findImageFiles( publicFolder ),
        folder:       `${publicPath}/${options.images}`,
        publicFolder: nuxt.options.dev ? publicFolder : '',
        project:      nuxt.options.dev ? nuxt.options.rootDir : ''
      })}\nexport const downloads = ${JSON.stringify({
        path:   `/${options.files}`,
        files:  nuxt.options.dev ? [] : findDownloads( publicFolder ),
        folder: `${publicPath}/${options.files}`
      })}`
    })

    const pages        = new Set( editable.filter( item => item.sources.some( source => source.asset )).map( item => item.name ))
    const dataPages    = new Set( editable.filter( item => hasOwnSeo( item )).map( item => item.name ))

    // Without a title, Nuxt Content makes one from the file name. Nobody wrote it, so an editor couldn't change it, and in
    // a translation it would hide the one of the main language.

    const ownTitles = new Set( editable.filter( item => item.main || !pages.has( item.name )).map( item => item.name ))

    nuxt.hook( 'content:file:afterParse', ({ file, content, collection }) => {

      // Nuxt Content repeats the title of the page here, which would look as if someone wrote it

      if ( dataPages.has( collection.name ))
        content.seo = readYaml( file.body )?.seo ?? {}

      if ( ownTitles.has( collection.name ) && !hasTitle( file.id, file.body ))
        delete content.title

      const generated = pages.has( collection.name ) && findGenerated( file.id, file.body, content as object )

      if ( generated )
        content.meta = { ...content.meta as object, alchemy: generated }
    })

    // Lets a project use the name without the language, with the fields of the main one

    const groups = editable.filter( item => item.group && !item.main && item.group !== item.name )

    addTypeTemplate({
      filename:    'types/alchemy-languages.d.ts',
      getContents: () => [
        'import type { Collections } from \'@nuxt/content\'',
        'declare global {',
        '  interface AlchemyLanguages {',
        ...groups.map( item => `    ${JSON.stringify( item.group )}: Collections[${JSON.stringify( item.name )}]` ),
        '  }',
        '  interface AlchemySettings {',
        ...settings.map( name => `    ${JSON.stringify( name )}: ${hasExactTimes && name === zonePlace ? '{ timeZone?: string }' : '{}'}` ),
        '  }',
        '}',
        'export {}'
      ].join( '\n' )
    }, { nuxt: true, nitro: true })

    // Nuxt Content keeps no Markdown, only what it made of it. The server needs the text itself, and in
    // production there are no content files, so they become a private part of the build.

    nuxt.hook( 'nitro:config', config => {

      if ( nuxt.options.dev )
        return

      config.serverAssets ??= []

      for ( const { asset, folder, include, exclude } of editable.flatMap( item => item.sources )) {
        if ( asset )
          config.serverAssets.push({ dir: resolvePath( nuxt.options.rootDir, folder ), ignore: [ ...exclude, '**/!(*.md)' ], pattern: include, baseName: asset })
      }

    })

    // Tells the editor at which address the content of a page is shown

    nuxt.options.alias['#alchemy/pages'] = addTemplate({
      filename:    'alchemy-pages.mjs',
      getContents: ({ app }) => `export const pageRoutes = ${JSON.stringify( findPageRoutes( app.pages ?? [] ))}`
    }).dst

    // Loading and displaying content, in development and production

    addComponent({ name: 'Editable', filePath: resolver.resolve( './runtime/components/Editable.vue' ) })
    nuxt.options.alias['#alchemy/renderer'] = resolvePath( dirname( resolveContentModule( nuxt.options.rootDir )), 'runtime/components/ContentRenderer.vue' )

    await prepareEditor( nuxt.options )

    addComponent({ name: 'EditableContent', filePath: resolver.resolve( './runtime/components/EditableContent.vue' ) })
    addComponent({ name: 'EditableImage', filePath: resolver.resolve( './runtime/components/EditableImage.vue' ) })
    addComponent({ name: 'EditablePages', filePath: resolver.resolve( './runtime/components/EditablePages.vue' ) })
    addComponent({ name: 'EditableList', filePath: resolver.resolve( './runtime/components/EditableList.vue' ) })
    addImports({ name: 'useAlchemyPage', from: resolver.resolve( './runtime/composables/useAlchemyPage' ) })
    addImports({ name: 'useAlchemySettings', from: resolver.resolve( './runtime/composables/useAlchemySettings' ) })
    addImports({ name: 'useEditableDocument', from: resolver.resolve( './runtime/composables/useEditableDocument' ) })
    addImports({ name: 'useEditableDocuments', from: resolver.resolve( './runtime/composables/useEditableDocuments' ) })
    addServerImports([
      { name: 'getAlchemySettings', from: resolver.resolve( './runtime/server/utils/alchemy-settings' ) },
      { name: 'getEditableLocales', from: resolver.resolve( './runtime/server/utils/locales' ) },
      { name: 'getEditableDocument', from: resolver.resolve( './runtime/server/utils/document' ) },
      { name: 'getEditableDocuments', from: resolver.resolve( './runtime/server/utils/documents' ) }
    ])

    const commits = await findCommits( nuxt.options.rootDir )

    // Settings a deployment provides through NUXT_ALCHEMY_* environment variables

    nuxt.options.runtimeConfig.alchemy = {
      github:    { appId: '', branch: 'main', folder: '', apiUrl: 'https://api.github.com', clientId: '', privateKey: '', repository: '', clientSecret: '', ...options.github },
      google:    { clientId: '', clientSecret: '' },
      name:      options.name ?? '',
      commit:    commits[0] ?? '',
      commits:   commits.slice( 1 ),
      computer:  nuxt.options.dev ? markOwnComputer( nuxt ) : '',
      // Trying something out must not end up among the drafts of the real site
      drafts:    options.drafts ?? ( nuxt.options.dev ? 'database' : 'github' ),
      secret:    '',
      editors:   '',
      siteUrl:   '',
      database:  nuxt.options.dev ? resolvePath( nuxt.options.rootDir, '.data/alchemy.sqlite' ) : '.data/alchemy.sqlite',
      settings:  editable.filter( item => settings.includes( item.group ?? item.name )).map( item => item.name ),
      loginPath: options.loginPath,

      // A deployment can turn it off, but not on, as the rest is only there with the option

      ...( options.assistants ? { assistants: true } : {}) as { assistants: boolean },

      ...nuxt.options.runtimeConfig.alchemy as object | undefined
    }

    const endpoints = [
      { route: options.loginPath, method: 'get', file: 'routes/login.get' },
      { route: `${options.loginPath}/preview`, method: 'get', file: 'routes/preview.get' },
      { route: '/api/_alchemy/field', method: 'patch', file: 'api/field.patch' },
      { route: '/api/_alchemy/list', method: 'patch', file: 'api/list.patch' },
      { route: '/api/_alchemy/text', method: 'get', file: 'api/text.get' },
      { route: '/api/_alchemy/text', method: 'patch', file: 'api/text.patch' },
      { route: '/api/_alchemy/file', method: 'post', file: 'api/file.post' },
      { route: '/api/_alchemy/image', method: 'post', file: 'api/image.post' },
      { route: '/api/_alchemy/image', method: 'delete', file: 'api/upload.delete' },
      { route: '/api/_alchemy/file', method: 'delete', file: 'api/upload.delete' },
      { route: '/api/_alchemy/files', method: 'get', file: 'api/files.get' },
      { route: '/api/_alchemy/images', method: 'get', file: 'api/images.get' },
      { route: '/api/_alchemy/send', method: 'post', file: 'api/send.post' },
      { route: '/api/_alchemy/undo', method: 'post', file: 'api/undo.post' },
      { route: '/api/_alchemy/todo', method: 'get', file: 'api/todo.get' },
      { route: '/api/_alchemy/check', method: 'post', file: 'api/check.post' },
      { route: '/api/_alchemy/find', method: 'get', file: 'api/find.get' },
      { route: '/api/_alchemy/draft', method: 'delete', file: 'api/draft.delete' },
      { route: '/api/_alchemy/drafts', method: 'delete', file: 'api/drafts.delete' },
      { route: '/api/_alchemy/publish', method: 'post', file: 'api/publish.post' },
      { route: '/api/_alchemy/preview', method: 'get', file: 'api/preview.get' },
      { route: '/api/_alchemy/preview', method: 'delete', file: 'api/preview.delete' },
      { route: '/api/_alchemy/preview-link', method: 'get', file: 'api/preview-link.get' },
      { route: '/api/_alchemy/preview-link', method: 'post', file: 'api/preview-link.post' },
      { route: '/api/_alchemy/preview-link', method: 'delete', file: 'api/preview-link.delete' },
      { route: '/api/_alchemy/fields', method: 'get', file: 'api/fields.get' },
      { route: '/api/_alchemy/drafts', method: 'get', file: 'api/drafts.get' },
      { route: '/api/_alchemy/history', method: 'get', file: 'api/history.get' },
      { route: '/api/_alchemy/changes', method: 'get', file: 'api/changes.get' },
      { route: '/api/_alchemy/restore', method: 'post', file: 'api/restore.post' },
      { route: '/api/_alchemy/logout', method: 'post', file: 'api/logout.post' },
      { route: '/api/_alchemy/session', method: 'get', file: 'api/session.get' },
      { route: '/api/_alchemy/document', method: 'get', file: 'api/document.get' },
      { route: '/api/_alchemy/links', method: 'get', file: 'api/links.get' },
      { route: '/api/_alchemy/details', method: 'get', file: 'api/details.get' },
      { route: '/api/_alchemy/documents', method: 'get', file: 'api/documents.get' },
      { route: '/api/_alchemy/page', method: 'get', file: 'api/page.get' },
      { route: '/api/_alchemy/page', method: 'post', file: 'api/page.post' },
      { route: '/api/_alchemy/page', method: 'patch', file: 'api/page.patch' },
      { route: '/api/_alchemy/page', method: 'delete', file: 'api/page.delete' },
      { route: '/api/_alchemy/github/login', method: 'get', file: 'api/github/login.get' },
      { route: '/api/_alchemy/github/callback', method: 'get', file: 'api/github/callback.get' },
      { route: '/api/_alchemy/google/login', method: 'get', file: 'api/google/login.get' },
      { route: '/api/_alchemy/google/callback', method: 'get', file: 'api/google/callback.get' }
    ] as const

    for ( const { route, method, file } of endpoints )
      addServerHandler({ route, method, handler: resolver.resolve( './runtime/server', file ) })

    // An assistant finds the first two by the address of the site, in the way its standard says

    const assistantEndpoints = [
      { route: `/.well-known/oauth-protected-resource${options.loginPath}/assistant`, method: 'get', file: 'routes/oauth-resource.get' },
      { route: `/.well-known/oauth-authorization-server${options.loginPath}`, method: 'get', file: 'routes/oauth-server.get' },
      { route: `${options.loginPath}/allow`, method: 'get', file: 'routes/allow.get' },
      { route: `${options.loginPath}/allow`, method: 'post', file: 'routes/allow.post' },
      { route: `${options.loginPath}/assistant`, method: undefined, file: 'routes/assistant' },
      { route: '/api/_alchemy/connections', method: 'get', file: 'api/connections.get' },
      { route: '/api/_alchemy/connections', method: 'delete', file: 'api/connections.delete' },
      { route: '/api/_alchemy/assistant-end', method: 'post', file: 'api/assistant-end.post' },
      { route: '/api/_alchemy/assistant-token', method: 'post', file: 'api/assistant-token.post' }
    ] as const

    // Without the option, none of it is part of the site

    for ( const { route, method, file } of options.assistants ? assistantEndpoints : [] )
      addServerHandler({ route, method, handler: resolver.resolve( './runtime/server', file ) })

    addServerHandler({ middleware: true, handler: resolver.resolve( './runtime/server/middleware/images' ) })

    // Only pages that editors can add and delete have an address they can change

    addServerHandler({ middleware: true, handler: resolver.resolve( './runtime/server/middleware/redirects' ) })

    // Signing in without an account must not exist outside development

    if ( nuxt.options.dev ) {
      addSiteCheck( nuxt.options.rootDir, notices )
      addServerHandler({ route: '/api/_alchemy/local-login', method: 'post', handler: resolver.resolve( './runtime/server/api/local-login.post' ) })
    }

    addServerPlugin( resolver.resolve( './runtime/server/plugins/github-drafts' ))
    addServerPlugin( resolver.resolve( './runtime/server/plugins/deploys' ))
    addServerPlugin( resolver.resolve( './runtime/server/plugins/private-pages' ))
    addPlugin({ src: resolver.resolve( './runtime/plugins/editor.client' ), mode: 'client' })
    addPlugin({ src: resolver.resolve( './runtime/plugins/downloads.client' ), mode: 'client' })

    // A project's cache rule for `/api/**` or `/**` must not apply to these

    const { routeRules } = nuxt.options

    for ( const path of [ '/api/_alchemy/**', options.loginPath, `${options.loginPath}/preview`, ...options.assistants ? assistantEndpoints.map( item => item.route ) : [] ])
      routeRules[path] = { ...routeRules[path], cache: false }

    // Nuxt would otherwise ask every visitor's browser to download the editor in advance

    nuxt.hook( 'build:manifest', disableEditorPrefetch )

  }
})

/** Packages of the text editor. Without this, a dev server reloads the page when it first finds them. */

const EDITOR_PACKAGES = [ 'commands', 'history', 'keymap', 'model', 'schema-list', 'state', 'view' ].map( name => `prosemirror-${name}` )

async function prepareEditor({ vite, rootDir }: Nuxt['options'] ) {

  // Some package managers keep them where only this module finds them

  const names = await Promise.all( EDITOR_PACKAGES.map( async name => await tryResolveModule( name, `${rootDir}/` ) ? name : `nuxt-alchemy > ${name}` ))

  vite.optimizeDeps         ??= {}
  vite.optimizeDeps.include   = [ ...vite.optimizeDeps.include ?? [], ...names ]

}

/** Turns prefetching off for the editor's files, and for the parts only the editor uses. */

function disableEditorPrefetch( manifest: Manifest ) {

  const sources = Object.keys( manifest ).filter( key => manifest[key]?.src )
  const editor  = sources.filter( key => manifest[key]?.src?.includes( 'runtime/editor/' ))
  const site    = findParts( manifest, sources.filter( key => !editor.includes( key )))
  const parts   = [ ...findParts( manifest, editor ) ].filter( key => !site.has( key ))

  // Stylesheets are listed on their own, by file name

  const styles = new Set( parts.flatMap( key => manifest[key]?.css ?? [] ))

  for ( const [ key, chunk ] of Object.entries( manifest )) {
    if ( parts.includes( key ) || styles.has( chunk.file ))
      chunk.prefetch = false
  }

}

/** Follows imports from the given files to everything that loads with them. */

function findParts( manifest: Manifest, keys: string[], found = new Set<string>()) {

  for ( const key of keys ) {

    if ( found.has( key ))
      continue

    found.add( key )
    findParts( manifest, manifest[key]?.imports ?? [], found )

  }

  return found

}

/**
 * Reads the collections from the project's `content.config.ts`.
 *
 * @param wrapper File that stands in for `@nuxt/content` and keeps each original schema
 */

async function loadCollections( rootDir: string, wrapper: string ) {

  // Nuxt Content offers this helper as a global, so a config may use it without importing it

  const scope    = globalThis as { defineContentConfig?: unknown }
  const previous = scope.defineContentConfig

  scope.defineContentConfig = ( config: ContentConfig ) => config

  try {

    const { config } = await loadConfig<ContentConfig>({
      cwd:           rootDir,
      name:          'content',
      defaultConfig: { collections: {} },
      jitiOptions:   {
        alias: {
          '@nuxt/content':         wrapper,
          '#alchemy/nuxt-content': resolveContentModule( rootDir )
        }
      }
    })

    return config.collections

  }
  finally {

    scope.defineContentConfig = previous

  }

}

/** Tells whether Nuxt Content keeps what a page has for search engines. */

function hasSeo({ extendedSchema }: DefinedCollectionWithSchema ) {

  return 'seo' in ( extendedSchema.definitions.__SCHEMA__?.properties ?? {})

}

/** Tells whether these settings have a place for the time zone of the site. */

function hasTimeZone({ extendedSchema }: DefinedCollectionWithSchema ) {

  const field = extendedSchema.definitions.__SCHEMA__?.properties?.[TIME_ZONE_FIELD] as { editor?: string } | undefined

  return field?.editor === 'timezone'

}

/** Finds the Nuxt Content installed in the project, so both modules share one copy. */

function resolveContentModule( rootDir: string ) {

  return resolveModule( '@nuxt/content', { url: pathToFileURL( `${rootDir}/` ) })

}

/** Keeps only what the server needs. A production build knows files by their place in the project only. */

function describeCollection( name: string, definition: DefinedCollectionWithSchema | undefined, nuxt: { rootDir: string, dev: boolean }, isPage: boolean, warn: ( message: string ) => void ): EditableCollection {

  if ( !definition )
    throw new Error( `[alchemy] Collection "${name}" does not exist in content.config.ts.` )

  const rules  = getFieldRules( name, definition, warn )
  const schema = definition.type === 'page' ? addPageFields( rules, isPage ) : isPage ? addSeoFields( rules ) : rules

  const sources = ( definition.source ?? [] )
    .filter( source => !source.repository )
    .map( source => ({ ...source, folder: source.cwd || resolvePath( nuxt.rootDir, 'content' ) }))
    .map( source => ({
      cwd:     nuxt.dev ? source.folder : '',
      folder:  relative( nuxt.rootDir, source.folder ).replaceAll( '\\', '/' ),
      prefix:  source.prefix ?? '',
      include: source.include,
      exclude: source.exclude ?? []
    }))

  return { name, schema, sources: definition.type === 'page' ? sources.map(( source, index ) => ({ ...source, asset: `alchemy-${name}-${index}` })) : sources }

}
