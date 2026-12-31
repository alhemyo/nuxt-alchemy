import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { findContentFile } from '../../src/runtime/server/utils/files'
import { it, expect, afterAll, beforeAll } from 'vitest'
import { rm, mkdir, mkdtemp, symlink, realpath, writeFile } from 'node:fs/promises'

let root: string
let content: string

beforeAll( async () => {
  root    = await realpath( await mkdtemp( join( tmpdir(), 'alchemy-' )))
  content = join( root, 'content' )
  await mkdir( join( content, 'en/news' ), { recursive: true })
  await Promise.all([ 'home.yml', 'draft.yml', 'en/news/a.yml' ].map( file => writeFile( join( content, file ), 'a: b' )))
  await writeFile( join( root, 'secret.yml' ), 'a: b' )
  await symlink( join( root, 'secret.yml' ), join( content, 'link.yml' ))
})

afterAll(() => rm( root, { recursive: true }))

it( 'finds files with and without a URL prefix', async () => {
  const all  = { cwd: content, prefix: '', include: '**/*.yml', exclude: [], folder: 'content' }
  const news = { cwd: content, prefix: '/news', include: 'en/news/*.yml', exclude: [], folder: 'content' }
  expect( await findContentFile( 'home/home.yml', [ all ])).toBe( join( content, 'home.yml' ))
  expect( await findContentFile( 'news/news/a.yml', [ news ])).toBe( join( content, 'en/news/a.yml' ))
})

it( 'never leaves the content folder or ignores an exclusion', async () => {
  const source = { cwd: content, prefix: '', include: '**/*', exclude: [ 'draft.yml' ], folder: 'content' }
  for ( const id of [ 'x/../secret.yml', 'x/link.yml', 'x/draft.yml', 'x//etc/hosts', 'x/en/../../secret.yml', 'x/missing.yml', 'x' ])
    expect( await findContentFile( id, [ source ])).toBeUndefined()
})
