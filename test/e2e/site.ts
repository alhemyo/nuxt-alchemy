import {
  cp,
  rm,
  mkdir,
  readdir,
  readFile,
  writeFile
} from 'node:fs/promises'
import { dirname } from 'node:path'
import { promisify } from 'node:util'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { spawn, execFile } from 'node:child_process'

const root = fileURLToPath( new URL( '../../', import.meta.url ))
const nuxt = `${root}node_modules/.bin/nuxt`

// Fixed texts, so trying things out in the playground doesn't break the tests

const CONTENT = `# Text for the homepage
hero:
  eyebrow: Neighbourhood bakery
  title: Bread worth getting up for
  lead: 'Three ingredients, one slow night.'

visit:
  title: Come by
  hours: Tuesday to Sunday # usually around noon
faq:
  # Asked daily
  - question: Gluten-free?
    answer: Not yet.
  - question: Order ahead?
    answer: By phone.
    updated: 2026-12-01
topics:
  - id: rye
    name: Rye
  - id: oven
    name: Oven
`

// The title and the first question only

const TRANSLATION = `hero:
  title: Добар леб
faq:
  - id: item-1
    question: Без глутен?
topics:
  - id: rye
    name: 'Рж'
`

const SETTINGS = `courseStart: 2027-03-01
coursePrice: 45
seats: 12 # free
isBooking: true
season: spring
openEvening: 2027-02-18T17:30:00Z
timeZone: Europe/Paris
discount: 10
topics: [ Sourdough, Shaping ]
`

const STORY = `---
# Shown in the menu too
title: About our bakery
---

We bake in a *small courtyard*, with flour from the mill next door. Most of it is __rye__,
and all of it is [stone-ground](https://example.com/mill).

## How we work

The dough rests for a whole night[^1]. Nothing gets hurried.

* Mixed at noon
* Shaped at six
    * Baguettes last

::callout{icon="star"}
Bring your own bag and the *second* loaf is half price.
::

| Day      | Opens |
|:---------|------:|
| Saturday |  7:00 |

\`\`\`sh
echo "Order by email"
\`\`\`

> Good bread needs time
> and a hot oven.

<!-- The map comes here later -->

Come by any morning.

[^1]: In summer a little less.
`

// One in each language, and one that isn't translated

const NEWS = {
  'news/winter.md':    '---\ntitle: Winter hours\ndate: 2026-12-01\n---\n\nWe open at *eight*.\n',
  'mk/news/winter.md': '---\ntitle: Зима\n---\n\nОтвораме во осум.\n'
}

const OVEN = '---\n# Big day\ntitle: New oven\ndate: 2026-11-12\nsummary: More room.\n---\n\nIt is here.\n'

/** Copies the playground, so a test can change its content and run beside the others. */

export async function createSite( name: string, hasMarkdownFields = false ) {
  const folder = `${root}.playground-${name}`
  await rm( folder, { recursive: true, force: true })
  await cp( `${root}playground`, folder, { recursive: true, filter: path => !/\/\.(nuxt|output|data|env)(\/|$)/.test( path ) })
  await writeFile( `${folder}/content/home.yml`, CONTENT )
  await writeFile( `${folder}/content/mk/home.yml`, TRANSLATION )
  await writeFile( `${folder}/content/site.yml`, SETTINGS )
  await writeFile( `${folder}/content/story.md`, STORY )
  await rm( `${folder}/content/mk/story.md`, { force: true })
  for ( const [ name, text ] of Object.entries( NEWS )) {
    await rm( dirname( `${folder}/content/${name}` ), { force: true, recursive: true })
    await mkdir( dirname( `${folder}/content/${name}` ), { recursive: true })
    await writeFile( `${folder}/content/${name}`, text )
  }
  await writeFile( `${folder}/content/news/oven.md`, OVEN )
  await writeFile( `${folder}/content/news-overview.yml`, '# Texts of this page\n' )
  await rm( `${folder}/public/images`, { force: true, recursive: true })
  // The playground has no list of single values, which works differently from a list of groups
  const source = await readFile( `${folder}/content.config.ts`, 'utf8' )
  const config = hasMarkdownFields ? source : source.replace( 'editor: \'markdown\'', 'editor: \'textarea\'' )
  await writeFile( `${folder}/content.config.ts`, config.replace( /( +)discount: .*/, '$&,\n$1topics: z.array( z.string().min( 1 ).max( 30 )).min( 1 ).max( 6 )' ))
  return { folder, remove: () => rm( folder, { recursive: true, force: true }) }
}

/** Adds a page without a translation file, and Markdown pages in a folder for each language. */

export async function addLanguages( folder: string ) {
  const files = {
    'late.yml':     'title: Late\ntext: Until ten\nnote: Ring twice\nisOpen: true\n',
    'early.yml':    'title: Early\ntext: From seven\nisOpen: true\n',
    'mk/early.yml': 'text: Од седум\nisOpen: true\n',
    'en/plain.md':  '---\ntitle: Plain\n---\nHello',
    'mk/plain.md':  'Здраво',
    'en/team.md':   '---\ntitle: Team\n---\nHello',
    'en/about.md':  '---\ntitle: About us\n---\nHello',
    'mk/about.md':  '---\ntitle: За нас\n---\nЗдраво'
  }
  await mkdir( `${folder}/content/en`, { recursive: true })
  for ( const [ name, text ] of Object.entries( files ))
    await writeFile( `${folder}/content/${name}`, text )
  const content = await readFile( `${folder}/content.config.ts`, 'utf8' )
  await writeFile( `${folder}/content.config.ts`, content
    .replace( 'export default', 'const late = z.object({ title: z.string(), text: z.string(), note: z.string().optional(), isOpen: z.boolean() })\n\nexport default' )
    .replace( 'collections: {', `collections: {
    late:     defineCollection({ type: 'data', source: 'late.yml', schema: late }),
    late_mk:  defineCollection({ type: 'data', source: 'mk/late.yml', schema: late }),
    early:    defineCollection({ type: 'data', source: 'early.yml', schema: late }),
    early_mk: defineCollection({ type: 'data', source: 'mk/early.yml', schema: late }),
    pages_en: defineCollection({ type: 'page', source: 'en/*.md', schema: z.object({ title: z.string() }) }),
    pages_mk: defineCollection({ type: 'page', source: 'mk/*.md', schema: z.object({ title: z.string() }) }),` ))
  const config = await readFile( `${folder}/nuxt.config.ts`, 'utf8' )
  await writeFile( `${folder}/nuxt.config.ts`, config.replace( 'pages: [ \'news\' ],', '$& collections: [ \'late\', \'early\', \'pages\' ],' ))
}

/** Reads all content files, by their place in a repository that holds the site in a folder. */

export async function readContent( folder: string ) {
  const names = ( await readdir( `${folder}/content`, { recursive: true })).filter( name => /\.(yml|md)$/.test( name ))
  return Object.fromEntries( await Promise.all( names.map( async name => [ `site/content/${name}`, await readFile( `${folder}/content/${name}`, 'utf8' ) ])))
}

export async function buildSite( folder: string ) {
  await promisify( execFile )( nuxt, [ 'build', folder ], { cwd: root, maxBuffer: 1e8, env: getEnvironment() })
}

export async function startSite( folder: string, mode: 'dev' | 'production', settings: Record<string, string | undefined> = {}, attempts = 3 ): Promise<{ url: string, stop: () => Promise<void> }> {
  const port   = await getFreePort()
  const url    = `http://localhost:${port}`
  const env    = { ...getEnvironment(), PORT: String( port ), HOST: 'localhost', NUXT_ALCHEMY_SITE_URL: url, NUXT_ALCHEMY_DRAFTS: 'database', NUXT_ALCHEMY_DATABASE: `${folder}/.data/alchemy.sqlite`, ...settings }
  const server = mode === 'dev'
    ? spawn( nuxt, [ 'dev', folder, '--port', String( port ), '--no-fork' ], { cwd: root, env, stdio: 'ignore' })
    : spawn( process.execPath, [ '--import', `${root}test/e2e/fake-google.mjs`, `${folder}/.output/server/index.mjs` ], { env, stdio: 'ignore' })
  const stop = async () => {
    if ( server.exitCode !== null )
      return
    const closed = new Promise( done => server.once( 'exit', done ))
    server.kill()
    await closed
  }
  const deadline = Date.now() + 60_000
  while ( Date.now() < deadline ) {
    // Something else on this computer can take the port first. The site then quits.
    if ( server.exitCode !== null && attempts > 1 )
      return startSite( folder, mode, settings, attempts - 1 )
    const response = await fetch( url ).catch(() => undefined )
    if ( response?.ok && ( await response.text()).includes( '<h1' ))
      return { url, stop }
    await new Promise( done => setTimeout( done, 250 ))
  }
  await stop()
  throw new Error( `The ${mode} site did not start.` )
}

/** Vitest sets NODE_ENV to "test", which would change how Nuxt builds. */

function getEnvironment() {
  const { NODE_ENV: _, VITEST: __, ...env } = process.env
  return env as NodeJS.ProcessEnv
}

// Each worker has its own range, below the ports that the system gives to others, such as the stand-in for GitHub

const FIRST_PORT = 20_000 + Number( process.env.VITEST_POOL_ID ?? 0 ) % 40 * 100

let lastPort = 0

async function getFreePort(): Promise<number> {
  const port   = FIRST_PORT + lastPort++ % 100
  const isFree = await new Promise<boolean>( done => {
    const server = createServer().once( 'error', () => done( false )).listen( port, () => server.close(() => done( true )))
  })
  return isFree ? port : getFreePort()
}
