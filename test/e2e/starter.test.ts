import { check } from '../../src/cli/check'
import { startSite } from './site'
import { createSite } from '../../src/cli/create'
import { addToConfig } from '../../src/cli/config-file'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { it, vi, expect, afterAll, beforeAll } from 'vitest'
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

import type { CheckGroup } from '../../src/runtime/types'

let root:   string
let site:   string
let said:   string[]
let server: Awaited<ReturnType<typeof startSite>> | undefined

const create  = ( name?: string, folder = root ) => createSite({ name, folder, say: text => { said.push( text ) } })
const read    = ( path: string ) => readFileSync( join( site, path ), 'utf8' )
const getPage = async ( path: string ) => ( await ( await fetch( server!.url + path, { headers: { accept: 'text/html' } })).text()).replace( /<!--.*?-->/g, '' )

beforeAll( async () => {
  // Next to the project's own packages, where the site finds Nuxt
  root = mkdtempSync( resolve( '.playground-starter-' ))
  said = []
  create( 'My Studio' )
  site = join( root, 'My Studio' )
  // The module from its source, under the name it is installed with
  mkdirSync( join( site, 'node_modules/nuxt-alchemy' ), { recursive: true })
  writeFileSync( join( site, 'node_modules/nuxt-alchemy/package.json' ), '{ "name": "nuxt-alchemy", "exports": { ".": "./index.ts", "./content": "./content.ts" } }' )
  writeFileSync( join( site, 'node_modules/nuxt-alchemy/index.ts' ), `export { default } from '${resolve( 'src/module' )}'` )
  writeFileSync( join( site, 'node_modules/nuxt-alchemy/content.ts' ), `export * from '${resolve( 'src/runtime/config/define' )}'` )
  // Someone adds a page that nobody wrote anything on yet
  writeFileSync( join( site, 'content.config.ts' ), read( 'content.config.ts' ).replace( '    home,\n', '    home,\n    about: z.object({ title: z.string().max( 60 ) }),\n' ))
  writeFileSync( join( site, 'app/pages/about.vue' ), '<script setup lang="ts">\nconst { Editable } = await useAlchemyPage( \'about\' )\n</script>\n<template><Editable as="h1" field="title" /></template>\n' )
  server = await startSite( site, 'dev' )
})

afterAll( async () => {
  await server?.stop()
  rmSync( root, { recursive: true, force: true })
})

it( 'copies everything, with the name of the site and this version of Alchemy', () => {
  const { name, dependencies } = JSON.parse( read( 'package.json' ))
  expect( name ).toBe( 'my-studio' )
  expect( dependencies['nuxt-alchemy'] ).toBe( `^${JSON.parse( readFileSync( 'package.json', 'utf8' )).version}` )
  expect( read( '.gitignore' ).split( '\n' )).toEqual( expect.arrayContaining([ '.env', 'node_modules', '.data' ]))
  expect( readdirSync( site )).not.toContain( 'gitignore' )
  expect( said.join( '\n' )).toContain( 'cd "My Studio"\n  npm install\n  npm run dev' )
})

it( 'never writes into a folder that has something in it', () => {
  mkdirSync( join( root, 'full' ))
  writeFileSync( join( root, 'full/notes.txt' ), 'Mine' )
  expect(() => create( 'full' )).toThrow( 'isn\'t empty' )
  expect(() => create( '.', join( root, 'full' ))).toThrow( 'isn\'t empty' )
  expect(() => create()).toThrow( 'Name the folder' )
  expect( readdirSync( join( root, 'full' ))).toEqual([ 'notes.txt' ])
})

it( 'fills a new repository', () => {
  const folder = join( root, 'cloned' )
  mkdirSync( join( folder, '.git' ), { recursive: true })
  create( '.', folder )
  expect( JSON.parse( readFileSync( join( folder, 'package.json' ), 'utf8' )).name ).toBe( 'cloned' )
  expect( said.at( -2 )).not.toContain( 'cd ' )
})

it( 'shows its pages in both languages', async () => {
  const home = await getPage( '/' )
  for ( const text of [ '<html  lang="en">', 'Make something with your hands</h1>', 'costs €45,', 'December 10, 2026', 'href="/news/second-kiln"', '12 Example Street' ])
    expect( home ).toContain( text )
  const german = await getPage( '/de' )
  for ( const text of [ 'Mach etwas mit deinen Händen</h1>', '10. Dezember 2026', 'class="button"', 'href="/de/news"', 'Beispielstraße 12' ])
    expect( german ).toContain( text )
  expect( await getPage( '/de/news/second-kiln' )).toContain( 'Ein zweiter Ofen ist unterwegs</h1>' )
  // Nobody translated this one yet
  expect( await getPage( '/de/news/open-evening' )).toContain( '<main lang="en">' )
  expect( await getPage( '/de/news/nothing' )).toContain( 'Diese Seite gibt es nicht</h1>' )
})

it( 'can be edited, and saves to its files', async () => {
  const change = { id: 'home_de/de/home.yml', field: 'hero.title', value: 'Hallo Ton', previous: 'Mach etwas mit deinen Händen', collection: 'home_de' }
  const { status } = await fetch( `${server!.url}/api/_alchemy/field`, { method: 'PATCH', body: JSON.stringify( change ), headers: { origin: server!.url, 'content-type': 'application/json' } })
  expect( status ).toBe( 200 )
  expect( read( 'content/de/home.yml' )).toContain( 'title: Hallo Ton\n' )
  await vi.waitFor( async () => expect( await getPage( '/de' )).toContain( 'Hallo Ton</h1>' ), { timeout: 10_000, interval: 200 })
})

it( 'saves the first title of a new page, which has none until then', async () => {
  expect( await getPage( '/about' )).not.toContain( 'About</h1>' )
  const change = { id: 'about/about.yml', field: 'title', value: 'First bowl', previous: null, collection: 'about' }
  const { status } = await fetch( `${server!.url}/api/_alchemy/field`, { method: 'PATCH', body: JSON.stringify( change ), headers: { origin: server!.url, 'content-type': 'application/json' } })
  expect( status ).toBe( 200 )
  expect( read( 'content/about.yml' )).toContain( 'title: First bowl\n' )
})

it( 'tells the bar what is still missing, while someone develops it', async () => {
  const response = await fetch( `${server!.url}/api/_alchemy/site-check` )
  const groups: CheckGroup[] = await response.json()
  expect( groups[0] ).toEqual({ title: 'Your site', findings: [ { mark: '✓', text: 'The pages and their fields are in order' } ] })
  expect( groups.slice( 1 ).flatMap( group => group.findings ).filter( finding => finding.needsSetup ).length ).toBeGreaterThan( 0 )
})

it( 'is ready for the setup and the check', async () => {
  expect( addToConfig( read( 'nuxt.config.ts' ), { modules: [], github: { repository: 'acme/studio', branch: 'main', folder: '' } })).toContain( 'github: { repository: \'acme/studio\', branch: \'main\' }' )
  // A copy, as the site is still running
  const copy = join( root, 'checked' )
  cpSync( site, copy, { recursive: true, filter: path => !/\/\.(nuxt|data)(\/|$)/.test( path ) })
  execFileSync( 'git', [ 'init', '-b', 'main' ], { cwd: copy, stdio: 'pipe' })
  const lines: string[] = []
  await check({ folder: copy, address: { api: 'http://127.0.0.1:1', google: 'http://127.0.0.1:1' }, computer: {}, say: text => { lines.push( text ) } })
  expect( lines.join( '\n' )).toContain( '✓ The pages and their fields are in order' )
  expect( lines.join( '\n' )).not.toContain( 'doesn\'t ignore .env' )
})
