import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { rm, mkdtemp, writeFile } from 'node:fs/promises'
import { findPageRoutes } from '../../src/page-routes'
import { it, expect, afterAll, beforeAll } from 'vitest'

let folder: string

beforeAll( async () => {
  folder = await mkdtemp( join( tmpdir(), 'alchemy-' ))
  for ( const name of [ 'home', 'about', 'team', 'news' ])
    await writeFile( join( folder, `${name}.vue` ), `<script setup>const { page } = await useAlchemyPage( '${name}' )</script>` )
  await writeFile( join( folder, 'plain.vue' ), '<template><p /></template>' )
})

afterAll(() => rm( folder, { recursive: true }))

const page = ( name: string, path: string, route = name, children: object[] = [] ) => ({ path, name: route, file: join( folder, `${name}.vue` ), children }) as never

it( 'knows where the content of each page is shown', () => {
  expect( findPageRoutes([ page( 'home', '/' ), page( 'plain', '/plain' ), page( 'about', '/about', 'about', [ page( 'team', 'team' ) ]) ])).toEqual({
    home:  [{ path: '/' }],
    about: [{ path: '/about' }],
    team:  [{ path: '/about/team' }]
  })
})

it( 'knows the address in each language, and leaves out addresses that change', () => {
  expect( findPageRoutes([ page( 'about', '/about', 'about___en' ), page( 'about', '/mk/za-nas', 'about___mk' ), page( 'news', '/news/:slug()' ) ])).toEqual({
    about: [{ path: '/about', locale: 'en' }, { path: '/mk/za-nas', locale: 'mk' }]
  })
})
