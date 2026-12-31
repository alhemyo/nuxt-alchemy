import { it, expect } from 'vitest'
import { addToConfig, describeConfig } from '../../src/cli/config-file'

const github  = { branch: 'main', folder: '', repository: 'acme/bakery' }
const TARGET  = 'github: { repository: \'acme/bakery\', branch: \'main\' }'
const modules = [ 'nuxt-alchemy' ]
const wrap    = ( text: string ) => `// Our site\nexport default defineNuxtConfig({${text}})\n`

it( 'adds to an empty config', () => {
  expect( addToConfig( wrap( '' ), { github, modules })).toBe( wrap( `\n  modules: [ 'nuxt-alchemy' ],\n  alchemy: {\n    ${TARGET}\n  }\n` ))
})

it( 'adds to the lists that are there, and keeps everything else', () => {
  expect( addToConfig( wrap( '\n  // modules: [ \'old\' ]\n  nitro: { modules: [] },\n  modules: [\n    \'@nuxt/content\', // first ]\n    [ \'@nuxtjs/i18n\', { a: [ 1 ] } ],\n  ],\n  alchemy: {\n    pages: [ \'news\' ]\n  }\n' ), { github, modules }))
    .toBe( wrap( `\n  // modules: [ 'old' ]\n  nitro: { modules: [] },\n  modules: [\n    '@nuxt/content', // first ]\n    [ '@nuxtjs/i18n', { a: [ 1 ] } ],\n    'nuxt-alchemy'\n  ],\n  alchemy: {\n    ${TARGET},\n    pages: [ 'news' ]\n  }\n` ))
  expect( addToConfig( wrap( ' modules: [ \'a\' ], alchemy: { pages: [] } ' ), { github, modules })).toBe( wrap( ` modules: [ 'a', 'nuxt-alchemy' ], alchemy: { ${TARGET}, pages: [] } ` ))
  expect( addToConfig( wrap( ' modules: [] ' ), { modules })).toBe( wrap( ' modules: [ \'nuxt-alchemy\' ] ' ))
})

it( 'leaves unusual configs alone', () => {
  expect( addToConfig( 'const config = {}\nexport default config', { modules })).toBeUndefined()
  expect( addToConfig( wrap( ' modules: getModules() ' ), { modules })).toBeUndefined()
  expect( addToConfig( wrap( ' alchemy: { github: { branch: \'live\' } } ' ), { github, modules: []})).toBeUndefined()
})

it( 'describes what to add by hand', () => {
  expect( describeConfig({ github: { ...github, folder: 'sites/shop' }, modules })).toBe( '  modules: [ \'nuxt-alchemy\' ],\n\n  alchemy: {\n    github: { repository: \'acme/bakery\', branch: \'main\', folder: \'sites/shop\' }\n  }' )
})
