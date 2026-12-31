import { check, checkRunningSite } from '../../src/cli/check'
import { loadNuxt } from '@nuxt/kit'
import { startGitHub } from './fake-github'
import { startGoogle } from './fake-google-server'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { it, vi, expect, afterAll, afterEach, beforeEach } from 'vitest'
import { rmSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'

let github:   Awaited<ReturnType<typeof startGitHub>>
let google:   Awaited<ReturnType<typeof startGoogle>>
let root:     string
let computer: Record<string, string>

const roots: string[] = []

const PAGE    = '<script setup lang="ts">\nconst { Editable } = await useAlchemyPage( \'home\' )\n</script>\n<template><Editable field="title" /></template>'
const CONTENT = `import { z } from 'zod'\nimport { defineAlchemyConfig } from 'nuxt-alchemy/content'\nexport default defineAlchemyConfig({ pages: { home: z.object({ title: z.string() }) } })\n`
const config  = ( more = '' ) => `export default defineNuxtConfig({ modules: [ '@nuxt/content', 'nuxt-alchemy' ], content: { experimental: { sqliteConnector: 'native' } }, alchemy: { github: { repository: 'acme/bakery', branch: 'main' }${more} } })`

/** Without the caches that Nuxt keeps whenever it reads a site. */
const listFiles = () => readdirSync( root, { recursive: true }).map( String ).filter( name => !/^(node_modules|\.data)(\/|$)/.test( name )).sort()

const write = ( path: string, text: string ) => {
  mkdirSync( join( root, path, '..' ), { recursive: true })
  writeFileSync( join( root, path ), text )
}

async function look() {
  const said: string[] = []
  const isReady = await check({ folder: root, address: { api: github.settings.NUXT_ALCHEMY_GITHUB_API_URL, google: google.url }, computer, say: text => { said.push( text ) } })
  return { isReady, text: said.join( '\n' ) }
}

beforeEach( async () => {
  github = await startGitHub({ 'package.json': '{}' })
  google = await startGoogle()
  mkdirSync( resolve( 'node_modules/.cache' ), { recursive: true })
  root = mkdtempSync( resolve( 'node_modules/.cache/check-' ))
  execFileSync( 'git', [ 'init', '-b', 'main' ], { cwd: root, stdio: 'pipe' })
  // The module from its source, under the name it is installed with
  write( 'node_modules/nuxt-alchemy/package.json', '{ "name": "nuxt-alchemy", "exports": { ".": "./index.ts", "./content": "./content.ts" } }' )
  write( 'node_modules/nuxt-alchemy/index.ts', `export { default } from '${resolve( 'src/module' )}'` )
  write( 'node_modules/nuxt-alchemy/content.ts', `export * from '${resolve( 'src/runtime/config/define' )}'` )
  write( '.gitignore', '.env\nnode_modules\n' )
  write( 'package.json', '{ "type": "module" }' )
  write( 'nuxt.config.ts', config())
  write( 'content.config.ts', CONTENT )
  write( 'content/home.yml', 'title: Hello\n' )
  write( 'app/pages/index.vue', PAGE )
  computer = {
    NUXT_ALCHEMY_EDITORS:              'ana@example.com,bo@example.com',
    NUXT_ALCHEMY_SITE_URL:             'http://localhost:3000',
    NUXT_ALCHEMY_GITHUB_APP_ID:        '12345',
    NUXT_ALCHEMY_GOOGLE_CLIENT_ID:     'known-id',
    NUXT_ALCHEMY_GITHUB_PRIVATE_KEY:   github.settings.NUXT_ALCHEMY_GITHUB_PRIVATE_KEY,
    NUXT_ALCHEMY_GOOGLE_CLIENT_SECRET: 'known-secret'
  }
})

afterEach( async () => {
  vi.unstubAllEnvs()
  await github.stop()
  await google.stop()
  roots.push( root )
})

// Nuxt writes its caches a moment after it is done, which would bring a folder back

afterAll( async () => {
  await new Promise( done => setTimeout( done, 500 ))
  roots.forEach( folder => rmSync( folder, { recursive: true, force: true }))
})

it( 'finds nothing wrong with a site that is ready, and changes nothing', async () => {
  const files = listFiles()
  const { text, isReady } = await look()
  expect( text ).not.toContain( '✗' )
  expect( isReady ).toBe( true )
  for ( const line of [ 'The pages and their fields are in order', 'can publish to the branch "main" of acme/bakery', 'Google knows the client', '2 people may edit', 'Everything is ready' ])
    expect( text ).toContain( line )
  expect( text ).not.toMatch( /PRIVATE KEY|known-secret|ana@/ )
  expect( listFiles()).toEqual( files )
})

it( 'names everything that is missing in a new site', async () => {
  computer = {}
  write( '.gitignore', '' )
  write( 'nuxt.config.ts', 'export default defineNuxtConfig({ modules: [ \'@nuxt/content\' ] })' )
  const { text, isReady } = await look()
  expect( isReady ).toBe( false )
  for ( const line of [ 'nuxt-alchemy is missing under `modules`', 'doesn\'t ignore .env', 'NUXT_ALCHEMY_GITHUB_APP_ID and NUXT_ALCHEMY_GITHUB_PRIVATE_KEY are missing', 'There is no way to sign in yet', 'NUXT_ALCHEMY_EDITORS is missing', 'NUXT_ALCHEMY_SITE_URL is missing', '6 things have to be solved' ])
    expect( text ).toContain( line )
})

it( 'says what is wrong with settings that are there', async () => {
  github.setInstalled( false )
  Object.assign( computer, { NUXT_ALCHEMY_EDITORS: 'ana', NUXT_ALCHEMY_SITE_URL: 'bakery.example', NUXT_ALCHEMY_GOOGLE_CLIENT_SECRET: 'old' })
  write( 'nuxt.config.ts', config( ', settings: [ \'shop\' ]' ))
  const { text } = await look()
  for ( const line of [ '✗ Collection "shop" does not exist', 'isn\'t installed on acme/bakery', 'Google doesn\'t accept', 'isn\'t an email address', 'the whole address of your site' ])
    expect( text ).toContain( line )
})

it( 'passes on what Alchemy says when the site starts', async () => {
  write( 'nuxt.config.ts', config( ', timeZone: \'Europe/Paris\'' ))
  expect(( await look()).text ).toContain( '! The time zone moved from nuxt.config.ts' )
  write( 'nuxt.config.ts', config())
  write( 'app/pages/index.vue', '<template><p /></template>' )
  expect(( await look()).text ).toContain( '! No page is editable yet' )
})

it( 'gives a site with exact times its time zone while someone develops it, never in a check', async () => {
  const read    = () => readFileSync( join( root, 'content/site.yml' ), 'utf8' )
  const develop = async () => ( await loadNuxt({ cwd: root, dev: true, ready: true, overrides: { _prepare: true, logLevel: 'silent' } as object })).close()
  await develop()
  expect( listFiles()).not.toContain( 'content/site.yml' )
  write( 'content.config.ts', CONTENT.replace( 'title: z.string()', 'title: z.string(), starts: z.iso.datetime().optional()' ))
  expect(( await look()).text ).toContain( '! The site has no time zone yet. Start it once with `nuxt dev`' )
  expect( listFiles()).not.toContain( 'content/site.yml' )
  // The old option counts, unless it never was a time zone
  write( 'nuxt.config.ts', config( ', timeZone: \'Asia/Tokyo\'' ))
  await develop()
  expect( read()).toMatch( /^# .*\ntimeZone: Asia\/Tokyo\n$/ )
  write( 'nuxt.config.ts', config( ', timeZone: \'Mars/Olympus\'' ))
  await develop()
  expect( read()).toContain( 'Asia/Tokyo' )
  write( 'content/site.yml', '' )
  await develop()
  expect( read()).toContain( `timeZone: ${Intl.DateTimeFormat().resolvedOptions().timeZone}\n` )
  write( 'nuxt.config.ts', config())
  expect(( await look()).text ).not.toContain( 'time zone' )
})

it( 'looks at the pages of a site that has no repository yet', async () => {
  // Git would find the repository of Alchemy in the folders above
  vi.stubEnv( 'GIT_CEILING_DIRECTORIES', join( root, '..' ))
  rmSync( join( root, '.git' ), { recursive: true, force: true })
  const { text, isReady } = await look()
  expect( isReady ).toBe( false )
  for ( const line of [ '✓ The pages and their fields are in order', '✗ This folder isn\'t in a Git repository yet', 'One thing has to be solved' ])
    expect( text ).toContain( line )
})

it( 'works without GitHub when drafts are in a file', async () => {
  delete computer.NUXT_ALCHEMY_GITHUB_APP_ID
  expect(( await look()).isReady ).toBe( false )
  write( 'nuxt.config.ts', config( ', drafts: \'database\'' ))
  const { text, isReady } = await look()
  expect( isReady ).toBe( true )
  expect( text ).toContain( 'nothing can be published' )
})

it( 'answers the bar for a site that is running, without a value of a setting', async () => {
  Object.entries( computer ).forEach(([ name, value ]) => vi.stubEnv( name, value ))
  const look = ( notices: string[] = []) => checkRunningSite({ folder: root, notices, address: { api: github.settings.NUXT_ALCHEMY_GITHUB_API_URL, google: google.url } })
  const groups = await look()
  expect( groups.map( group => group.title )).toEqual([ 'Your site', 'Publishing to GitHub', 'Signing in', 'The live site' ])
  expect( groups.flatMap( group => group.findings ).filter( finding => finding.mark === '✗' )).toEqual([])
  expect( JSON.stringify( groups )).not.toMatch( /PRIVATE KEY|known-secret|ana@/ )
  vi.stubEnv( 'NUXT_ALCHEMY_GOOGLE_CLIENT_SECRET', 'old' )
  github.setInstalled( false )
  const [ site, publishing, signIn ] = await look([ 'Two schemas differ' ])
  expect( site!.findings ).toEqual([ { mark: '!', text: 'Two schemas differ' } ])
  expect( publishing!.findings ).toEqual([ { mark: '✗', text: 'The app isn\'t installed on acme/bakery.', canWait: true, needsSetup: true } ])
  expect( signIn!.findings[0] ).toEqual({ mark: '✗', text: expect.stringContaining( 'Google doesn\'t accept' ) })
})

it( 'checks GitHub when people sign in with it, and Google only when it is used too', async () => {
  delete computer.NUXT_ALCHEMY_GOOGLE_CLIENT_ID
  delete computer.NUXT_ALCHEMY_GOOGLE_CLIENT_SECRET
  Object.assign( computer, { NUXT_ALCHEMY_GITHUB_CLIENT_ID: 'known-id', NUXT_ALCHEMY_GITHUB_CLIENT_SECRET: 'known-secret' })
  const ready = await look()
  expect( ready.isReady ).toBe( true )
  expect( ready.text ).toContain( '✓ GitHub knows the app' )
  expect( ready.text ).not.toMatch( /Google|known-secret/ )
  github.setPermissions({ contents: 'write' })
  expect(( await look()).text ).toContain( '✗ GitHub doesn\'t tell the app who signs in' )
  computer.NUXT_ALCHEMY_GITHUB_CLIENT_SECRET = 'old'
  expect(( await look()).text ).toContain( '✗ GitHub doesn\'t accept the app\'s client id and secret' )
  delete computer.NUXT_ALCHEMY_GITHUB_CLIENT_SECRET
  expect(( await look()).text ).toContain( '✗ NUXT_ALCHEMY_GITHUB_CLIENT_SECRET is missing' )
})
