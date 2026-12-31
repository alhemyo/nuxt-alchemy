import { readFile, writeFile } from 'node:fs/promises'
import { startGitHub } from './fake-github'
import { createPicture } from '../images'
import { googleSettings, signIn } from './browser'
import { buildSite, startSite, createSite } from './site'
import { it, expect, afterAll, describe, afterEach, beforeAll, beforeEach } from 'vitest'

import type { Draft, TextMark, SavedText, BlockContent, EditableText, PublishRequest } from '../../src/runtime/types'

const PATH    = 'site/content/story.md'
const MK_PATH = 'site/content/mk/story.md'

const HOME_PATH = 'site/content/home.yml'

let site: Awaited<ReturnType<typeof createSite>>
let newer: Awaited<ReturnType<typeof createSite>>
let server: Awaited<ReturnType<typeof startSite>>
let github: Awaited<ReturnType<typeof startGitHub>>
let source: string
let home: string
let expected: string
let ana: string
let boris: string

const words     = ( text: string, ...marks: TextMark[] ): BlockContent => ({ type: 'text', text, ...marks.length && { marks } })
const paragraph = ( ...content: ( string | BlockContent )[] ): BlockContent => ({ type: 'paragraph', content: content.map( item => typeof item === 'string' ? words( item ) : item ) })

function getText( path: string, cookie = '', url = server.url ) {
  return fetch( url + path, { headers: { cookie } }).then( response => response.text())
}

/** What a page shows, without what only matters to the browser's code. */

async function getMain( path: string, cookie = '', url = server.url ) {
  return ( await getText( path, cookie, url )).match( /<main[^]*<\/main>/ )![0]
}

function send( method: string, path: string, body: object, cookie = ana, origin = server.url ) {
  return fetch( `${server.url}/api/_alchemy/${path}`, { method, body: JSON.stringify( body ), headers: { cookie, origin, 'content-type': 'application/json' } })
}

function getReference( collection: string ) {
  return { collection, id: `${collection}/${collection.endsWith( '_mk' ) ? 'mk/' : ''}${collection.replace( '_mk', '' )}.${collection.startsWith( 'story' ) ? 'md' : 'yml'}` }
}

async function load( collection = 'story', field = 'body', cookie = ana ) {
  const response = await fetch( `${server.url}/api/_alchemy/text?${new URLSearchParams({ ...getReference( collection ), field })}`, { headers: { cookie } })
  expect( response.status, await response.clone().text()).toBe( 200 )
  return await response.json() as EditableText
}

function read( node: BlockContent ): string {
  return node.text ?? ( node.content ?? [] ).map( read ).join( '' )
}

interface Options {
  field?:      string
  cookie?:     string
  collection?: string
}

/** Changes the parts of a text like an editor does, and sends the whole text. */

async function edit( change: ( parts: BlockContent[] ) => void, { field = 'body', cookie = ana, collection = 'story' }: Options = {}) {
  const { doc, version } = await load( collection, field )
  change( doc.content! )
  return send( 'PATCH', 'text', { ...getReference( collection ), field, version, content: doc }, cookie )
}

async function save( ...options: Parameters<typeof edit> ) {
  const response = await edit( ...options )
  expect( response.status, await response.clone().text()).toBe( 200 )
  return ( await response.json() as { value: SavedText }).value
}

/** Finds a part by its first words. */

function find( parts: BlockContent[], start: string ) {
  const index = parts.findIndex( part => read( part ).startsWith( start ))
  expect( index, start ).not.toBe( -1 )
  return index
}

const replace = ( start: string, content: string | BlockContent ) => ( parts: BlockContent[] ) => {
  parts[find( parts, start )] = typeof content === 'string' ? paragraph( content ) : content
}
const add    = ( after: string, ...texts: string[] ) => ( parts: BlockContent[] ) => void parts.splice( find( parts, after ) + 1, 0, ...texts.map( text => paragraph( text )))
const remove = ( start: string ) => ( parts: BlockContent[] ) => void parts.splice( find( parts, start ), 1 )

const MESSAGE = 'New texts'

async function getDrafts() {
  return await ( await fetch( `${server.url}/api/_alchemy/drafts`, { headers: { cookie: ana } })).json() as Draft[]
}

async function publish( override: Partial<PublishRequest> = {}, choose = ( _: Draft ) => true ) {
  const drafts   = ( await getDrafts()).filter( choose ).map(({ id, field, updatedAt, collection }) => ({ id, field, updatedAt, collection, ...override }))
  const response = await send( 'POST', 'publish', { drafts, message: MESSAGE })
  return { status: response.status, body: await response.json() }
}

beforeAll( async () => {
  site   = await createSite( 'markdown', true )
  newer  = await createSite( 'markdown-newer', true )
  home   = await readFile( `${site.folder}/content/home.yml`, 'utf8' )
  source = await readFile( `${site.folder}/content/story.md`, 'utf8' )
  expected = source
    .replace( 'title: About our bakery', 'title: Our story' )
    .replace( 'small courtyard', 'tiny courtyard' )
    .replace( '## How we work\n', '## How we work\n\nIt starts at 10:30, with *one* bowl.\n' )
    .replace( '    * Baguettes last', '    * Baguettes last\n* Baked at four' )
    .replace( 'Come by any morning.\n\n', '' )
  await writeFile( `${newer.folder}/content/story.md`, expected )
  // The playground shows code without colours
  for ( const { folder } of [ site, newer ]) {
    const config = await readFile( `${folder}/nuxt.config.ts`, 'utf8' )
    await writeFile( `${folder}/nuxt.config.ts`, config.replace( 'experimental: {', 'build: { markdown: { highlight: { theme: \'github-light\', langs: [ \'sh\' ] } } }, $&' ))
  }
  await Promise.all([ buildSite( site.folder ), buildSite( newer.folder ) ])
})

beforeEach( async () => {
  github = await startGitHub({ [PATH]: source, [HOME_PATH]: home })
  server = await startSite( site.folder, 'production', { ...googleSettings, ...github.settings, NUXT_ALCHEMY_GITHUB_FOLDER: 'site', NUXT_ALCHEMY_DATABASE: `${site.folder}/.data/${crypto.randomUUID()}.sqlite` })
  ana    = ( await signIn( server.url, 'ana@example.com' )).cookie
  boris  = ( await signIn( server.url, 'boris@example.com' )).cookie
})

afterEach( async () => {
  await server.stop()
  await github.stop()
})

afterAll(() => Promise.all([ site?.remove(), newer?.remove() ]))

describe( 'a Markdown page', () => {
  it( 'is the same for visitors as without the editor, and keeps its source private', async () => {
    const page = await getText( '/story' )
    expect( page ).not.toMatch( /alchemy-block|__rye__|The map comes here/ )
    expect( await getMain( '/story', ana )).toBe( await getMain( '/story' ))
    const reference = new URLSearchParams({ ...getReference( 'story' ), field: 'body' })
    expect(( await fetch( `${server.url}/api/_alchemy/text?${reference}` )).status ).toBe( 401 )
    for ( const path of [ '/story.md', '/content/story.md', '/raw/story.md' ])
      expect( await getText( path )).not.toContain( '__rye__' )
  })
  it( 'is one draft however much of it changes, and every other line stays as it is', async () => {
    await save( parts => {
      replace( 'We bake', paragraph( 'We bake in a ', words( 'tiny courtyard', { type: 'em' }), ', with flour from the mill next door. Most of it is ', words( 'rye', { type: 'strong' }), ', and all of it is ', words( 'stone-ground', { type: 'link', attrs: { href: 'https://example.com/mill', title: null } }), '.' ))( parts )
      add( 'How we work', 'It starts at 10:30, with one bowl.' )( parts )
      parts[find( parts, 'Mixed' )]!.content!.push({ type: 'list_item', content: [ paragraph( 'Baked at four' ) ] })
    })
    await save( parts => {
      replace( 'It starts', paragraph( 'It starts at 10:30, with ', words( 'one', { type: 'em' }), ' bowl.' ))( parts )
      remove( 'Come by' )( parts )
    }, { cookie: boris })
    expect(( await send( 'PATCH', 'field', { ...getReference( 'story' ), field: 'title', value: 'Our story', previous: 'About our bakery' })).status ).toBe( 200 )
    const drafts = await getDrafts()
    expect( drafts.map( draft => draft.field ).sort()).toEqual([ 'body', 'title' ])
    const draft = drafts.find( item => item.field === 'body' )!
    expect( draft.value ).toMatch( /^We bake in a tiny courtyard.* … It starts at 10:30, with one bowl. … Mixed at noon Shaped at six Baguettes last Baked at four$/ )
    expect( draft.base ).toMatch( / … Come by any morning.$/ )
    expect( await getMain( '/story' )).toContain( 'small courtyard' )
    const preview = await getMain( '/story', ana )
    expect( preview ).toContain( 'tiny courtyard' )
    expect( await publish()).toMatchObject({ status: 200, body: { published: 2 } })
    expect( github.getFiles()[PATH] ).toBe( expected )
    expect( github.getHead().message ).toContain( 'text (story/story.md)' )
    expect( await getDrafts()).toEqual([])
    // The page visitors get now is the one the next build will make
    const published = await getMain( '/story' )
    expect( published ).toBe( preview )
    const deployed = await startSite( newer.folder, 'production', googleSettings )
    try {
      expect( published ).toBe( await getMain( '/story', '', deployed.url ))
    }
    finally {
      await deployed.stop()
    }
  })
  it( 'shows the editor every part of a developer, in its place', async () => {
    const { doc, rest, locked } = await load()
    const keys = doc.content!.flatMap( part => part.type === 'locked_block' ? [ String( part.attrs!.key ) ] : [] )
    expect( keys ).toHaveLength( 2 )
    expect( Object.keys( locked ).sort()).toEqual([ ...keys ].sort())
    expect( keys.map( key => locked[key]!.find( node => node.tag )?.tag )).toEqual([ 'callout', 'table' ])
    expect( JSON.stringify( rest )).toContain( 'In summer a little less.' )
  })
  it( 'can have its code changed, line by line', async () => {
    const { doc, colors } = await load()
    const index = find( doc.content!, 'echo' )
    expect( doc.content![index] ).toEqual({ type: 'code_block', attrs: { info: 'sh' }, content: [ words( 'echo "Order by email"' ) ] })
    expect( colors ).toHaveLength( 1 )
    expect( colors[0]!.pieces.length ).toBeGreaterThan( 1 )
    await save( parts => void ( parts[index]!.content![0]!.text += '\n  echo "*Or* <b>call</b>"' ))
    const preview = await getMain( '/story', ana )
    expect( preview ).toContain( '*Or* &lt;b&gt;call&lt;/b&gt;' )
    expect( await getMain( '/story' )).not.toContain( '*Or*' )
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[PATH] ).toBe( source.replace( 'echo "Order by email"', 'echo "Order by email"\n  echo "*Or* <b>call</b>"' ))
    expect( await getMain( '/story' )).toBe( preview )
    // The line that is the same keeps its colours
    expect( preview.match( /<pre[^]*?<\/pre>/ )![0] ).toMatch( /<span class="[^"]*line[^"]*"[^>]*><span class="[^"]+"[^>]*>echo/ )
  })
  it( 'can have images, which are published with it', async () => {
    const body     = new Uint8Array( await createPicture().png().toBuffer())
    const response = await fetch( `${server.url}/api/_alchemy/image`, { method: 'POST', body, headers: { cookie: ana, origin: server.url } })
    const { path } = await response.json() as { path: string }
    const image    = ( src: string ): BlockContent => paragraph({ type: 'image', attrs: { src, alt: 'A loaf', title: null } })
    expect(( await edit( parts => void parts.unshift( image( 'https://evil.example/pixel.png' )))).status ).toBe( 422 )
    await save( parts => void parts.unshift( image( path )))
    expect( await getMain( '/story', ana )).toContain( `src="${path}"` )
    expect( await getMain( '/story' )).not.toContain( path )
    expect(( await publish()).status ).toBe( 200 )
    expect( github.getFiles()[PATH] ).toBe( source.replace( '\n\nWe bake', `\n\n![A loaf](${path})\n\nWe bake` ))
    expect( github.getFiles()[`site/public${path}`] ).toMatch( /^base64:/ )
    expect( await getMain( '/story' )).toContain( `src="${path}"` )
  })
  it( 'refuses what only a developer may change, and anything unsafe', async () => {
    const refused = [
      edit( parts => void parts.splice( parts.findIndex( part => part.type === 'locked_block' ), 1 )),
      edit( remove( 'The dough' )),
      edit( replace( 'The dough', 'No footnote' )),
      edit( replace( 'We bake', paragraph( 'New footnote', { type: 'locked', attrs: { source: '<script>', label: 'x' } }))),
      edit( replace( 'We bake', paragraph( words( 'x', { type: 'link', attrs: { href: 'javascript:alert(1)', title: null } })))),
      edit( replace( 'We bake', { type: 'html', content: [ words( '<script>' ) ] }))
    ]
    expect(( await Promise.all( refused )).map( response => response.status )).toEqual( refused.map(() => 422 ))
    const { doc, version } = await load()
    const change = { ...getReference( 'story' ), field: 'body', content: doc, version }
    expect(( await send( 'PATCH', 'text', change, '' )).status ).toBe( 401 )
    expect(( await send( 'PATCH', 'text', change, ana, 'https://evil.example' )).status ).toBe( 403 )
    expect(( await send( 'PATCH', 'text', { ...change, version: undefined })).status ).toBe( 400 )
    expect(( await send( 'PATCH', 'text', { ...change, content: null })).status ).toBe( 422 )
    expect(( await send( 'PATCH', 'text', { ...change, ...getReference( 'home' ) })).status ).toBe( 404 )
    expect(( await send( 'PATCH', 'text', { ...change, ...getReference( 'home' ), field: 'hero.title' })).status ).toBe( 400 )
    expect( await getDrafts()).toEqual([])
  })
  it( 'shows HTML as the characters that were typed', async () => {
    await save( replace( 'Come by', '<img src=x onerror=alert(1)> ::callout {{ $doc.title }}' ))
    expect( await publish()).toMatchObject({ status: 200 })
    expect( await getMain( '/story' )).toContain( '&lt;img src=x onerror=alert(1)&gt; ::callout {{ $doc.title }}' )
  })
  it( 'notices when someone else saved the text first', async () => {
    const { doc, version } = await load()
    await save( replace( 'Come by', 'Ana' ))
    expect(( await send( 'PATCH', 'text', { ...getReference( 'story' ), field: 'body', version, content: doc }, boris )).status ).toBe( 409 )
  })
  it( 'is undone as a whole, and leaves nothing to publish when it is as before', async () => {
    await save( add( 'How we work', 'First', 'Second' ))
    await save( replace( 'Come by', 'Changed' ))
    const [ draft, ...others ] = await getDrafts()
    expect( others ).toEqual([])
    expect(( await send( 'DELETE', 'draft', draft! )).status ).toBe( 200 )
    expect( await getMain( '/story', ana )).toBe( await getMain( '/story' ))
    await save( replace( 'Come by', 'Changed' ))
    await save( replace( 'Changed', 'Come by any morning.' ))
    expect( await getDrafts()).toEqual([])
  })
  it( 'can be taken back right after it was saved', async () => {
    const before     = await getMain( '/story', ana )
    const { revert } = await ( await edit( replace( 'Come by', 'Changed' ))).json()
    expect( await getMain( '/story', ana )).not.toBe( before )
    expect(( await send( 'POST', 'undo', { key: revert })).status ).toBe( 200 )
    expect( await getMain( '/story', ana )).toBe( before )
    expect( await getDrafts()).toEqual([])
  })
  it( 'can be published and changed again before the next build', async () => {
    await save( add( 'How we work', 'First' ))
    expect( await publish()).toMatchObject({ status: 200 })
    await save( replace( 'First', 'Second' ))
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[PATH] ).toBe( source.replace( '## How we work\n', '## How we work\n\nSecond\n' ))
    expect( await getMain( '/story' )).toContain( 'Second' )
  })
})

describe( 'changes by others', () => {
  it( 'to another paragraph stay, whatever moved', async () => {
    await save( replace( 'Come by', 'Mine' ))
    github.push({ [PATH]: source.replace( 'We bake', 'New at the top.\n\nWe always bake' ) })
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[PATH] ).toBe( source.replace( 'We bake', 'New at the top.\n\nWe always bake' ).replace( 'Come by any morning.', 'Mine' ))
    expect( await getMain( '/story' )).toMatch( /We always bake[^]*Mine/ )
  })
  it.each([
    [ 'mine', 'Mine' ],
    [ 'theirs', 'Theirs' ]
  ] as const )( 'to the same paragraph ask which one to keep, and leave the rest: %s', async ( choice, text ) => {
    await save( parts => {
      replace( 'Come by', 'Mine' )( parts )
      add( 'How we work', 'Also mine' )( parts )
    })
    const pushed = source.replace( 'Come by any morning.', 'Theirs' )
    github.push({ [PATH]: pushed })
    const refused = await publish()
    expect( refused ).toMatchObject({ status: 409, body: { data: { issues: [ { parts: { mine: 'Mine', theirs: 'Theirs' } } ] } } })
    expect( github.getFiles()[PATH] ).toBe( pushed )
    expect( await publish({ choice, theirs: refused.body.data.issues[0].theirs })).toMatchObject({ status: 200 })
    expect( github.getFiles()[PATH] ).toBe( source.replace( 'Come by any morning.', text ).replace( '## How we work\n', '## How we work\n\nAlso mine\n' ))
    expect( await getMain( '/story' )).toContain( text )
  })
  it( 'can remove the paragraph, which asks too', async () => {
    await save( replace( 'Come by', 'Mine' ))
    github.push({ [PATH]: source.replace( 'Come by any morning.\n\n', '' ) })
    const { body } = await publish()
    expect( body.data.issues ).toMatchObject([ { parts: { mine: 'Mine', theirs: '' } } ])
    expect( await publish({ choice: 'mine', theirs: body.data.issues[0].theirs })).toMatchObject({ status: 200 })
    expect( github.getFiles()[PATH] ).toContain( '\n\nMine\n\n[^1]:' )
  })
})

describe( 'a translation', () => {
  it( 'shows the main language as one untranslated text, and starts as a copy of it', async () => {
    expect( await getMain( '/mk/story' )).toBe( await getMain( '/story' ))
    expect( await load( 'story_mk' )).toMatchObject({ isUntranslated: true })
    const saved = await save( replace( 'Come by', 'Дојди секое утро: од 7' ), { collection: 'story_mk' })
    expect( saved.text.isUntranslated ).toBe( false )
    expect( await getMain( '/mk/story' )).not.toContain( 'Дојди' )
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[MK_PATH] ).toBe( source.slice( source.indexOf( 'We bake' )).replace( 'Come by any morning.', 'Дојди секое утро: од 7' ))
    expect( github.getFiles()[PATH] ).toBe( source )
    const page = await getMain( '/mk/story' )
    expect( page ).toContain( 'Дојди секое утро: од 7' )
    expect( page ).toContain( '<h1>About our bakery</h1>' )
    // Its title comes later, and then the file has one
    expect(( await send( 'PATCH', 'field', { ...getReference( 'story_mk' ), field: 'title', value: 'Приказна', previous: null })).status ).toBe( 200 )
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[MK_PATH] ).toMatch( /^---\ntitle: Приказна\n---\n\nWe bake/ )
    expect( await getMain( '/mk/story' )).toContain( '<h1>Приказна</h1>' )
  })
})

describe( 'a Markdown field', () => {
  const answer = { field: 'faq.item-1.answer', collection: 'home' }
  const html   = async ( path = '/', cookie = '' ) => ( await getMain( path, cookie )).replace( /<!--.*?-->/g, '' )
  const rich   = ( parts: BlockContent[] ) => void parts.splice( 0, parts.length, paragraph( 'Not ', words( 'yet', { type: 'strong' }), '.' ), { type: 'bullet_list', content: [ 'Rye', 'Oat' ].map( text => ({ type: 'list_item', content: [ paragraph( text ) ] })) })
  it( 'is shown with its formatting, and saved inside its list', async () => {
    expect( await html()).toContain( '<div><p>Not yet.</p></div>' )
    const saved = await save( rich, answer )
    expect( saved.value ).toBe( 'Not **yet**.\n\n- Rye\n- Oat' )
    expect( await html()).toContain( '<div><p>Not yet.</p></div>' )
    expect( await html( '/', ana )).toMatch( /<p>Not <strong>yet<\/strong>\.<\/p>\s*<ul><li>Rye<\/li><li>Oat<\/li><\/ul>/ )
    expect(( await getDrafts()).map( draft => draft.field )).toEqual([ 'faq' ])
    expect( await publish()).toMatchObject({ status: 200 })
    expect( github.getFiles()[HOME_PATH] ).toContain( '    answer: |-\n      Not **yet**.\n\n      - Rye\n      - Oat\n' )
    expect( await html()).toBe( await html( '/', ana ))
  })
  it( 'takes only simple formatting, and only from the editor', async () => {
    expect(( await edit( parts => void parts.push({ type: 'heading', attrs: { level: 2 }, content: [ words( 'x' ) ] }), answer )).status ).toBe( 422 )
    expect(( await edit( parts => void parts.push( paragraph( 'x'.repeat( 400 ))), answer )).status ).toBe( 422 )
    expect(( await edit( parts => void parts.splice( 0 ), answer )).status ).toBe( 422 )
    expect(( await send( 'PATCH', 'field', { ...getReference( 'home' ), field: answer.field, value: '<script>', previous: 'Not yet.' })).status ).toBe( 400 )
    expect(( await send( 'PATCH', 'list', { ...getReference( 'home' ), field: 'faq', action: 'add', value: { question: 'x', answer: '<script>' } })).status ).toBe( 422 )
    expect( await getDrafts()).toEqual([])
  })
  it( 'can be a part of a new item', async () => {
    const doc      = { type: 'doc', content: [ paragraph( 'Yes, ', words( 'daily', { type: 'em' })), paragraph( '1. <b>' ) ] }
    const response = await send( 'PATCH', 'list', { ...getReference( 'home' ), field: 'faq', action: 'add', value: { question: 'Open?', answer: doc } })
    expect( response.status, await response.clone().text()).toBe( 200 )
    expect( await html( '/', ana )).toMatch( /<p>Yes, <em>daily<\/em><\/p>\s*<p>1\. &lt;b&gt;<\/p>/ )
  })
  it( 'shows the main language until it is translated', async () => {
    const mk = { ...answer, collection: 'home_mk' }
    expect( await html( '/mk' )).toContain( '<div><p>Not yet.</p></div>' )
    expect( await load( mk.collection, mk.field )).toMatchObject({ isUntranslated: true })
    await save( parts => { parts[0] = paragraph( 'Уште не.' ) }, mk )
    expect( await load( mk.collection, mk.field )).toMatchObject({ isUntranslated: false })
    expect( await html( '/mk', ana )).toContain( '<div><p>Уште не.</p></div>' )
    expect( await html( '/', ana )).toContain( '<div><p>Not yet.</p></div>' )
  })
})
