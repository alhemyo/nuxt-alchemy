// The address in search engines and shared links

const url = process.env.NODE_ENV === 'development' ? 'http://localhost:3000' : 'https://alchemy.alhemyos.com'

// Alchemy's source has its own copies of these packages, and TypeScript takes two copies for two different
// things. So checking the types always uses the copies in this folder

const shared = [ '@nuxt/content', 'unified', 'remark-gfm', 'remark-mdc', 'remark-parse', 'remark-stringify' ]
const paths  = Object.fromEntries( shared.map( name => [ name, [ `../node_modules/${name}` ]]))
const types  = { compilerOptions: { paths } }

export default defineNuxtConfig({
  extends:   [ 'docus' ],
  css:       [ '~/assets/main.css' ],

  // Straight from the source, so these pages are always edited with the version they describe

  modules:   [ '../src/module' ],
  site:      { url, name: 'Alchemy' },
  llms:      { domain: url },

  // While developing, Alchemy goes by the address in the browser

  $production: { runtimeConfig: { alchemy: { siteUrl: url } } },

  // The letters of the logo. They are downloaded when the site is built, so visitors only talk to this site

  fonts:     { families: [ { name: 'Figtree', weights: [ 400, 500, 600, 700 ], global: true } ] },
  alchemy:   { name: 'Alchemy', pages: [ 'docs' ] },

  // Docus only lists its own kind of home page

  sitemap:   { urls: [ '/' ] },

  // Docus writes every page to a file. Hosts such as Netlify serve those without asking Alchemy, and editors
  // wouldn't see their drafts. So the server makes each page, and its picture for shared links, when asked

  nitro: {
    prerender:  { crawlLinks: false, ignore: [ /^\/$/ ] },
    typescript: { tsConfig: types }
  },

  ogImage: { zeroRuntime: false },

  typescript: {
    tsConfig:       types,
    sharedTsConfig: types,
    nodeTsConfig:   { compilerOptions: { paths: { ...paths, '#imports': [ './types/nitro-imports' ] } } }
  },

  devtools:  { enabled: false },
  telemetry: false
})
