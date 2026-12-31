import { languages } from '../../src/runtime/editor/state'
import { getImage, getHeading, groupByPlace, describeBefore, describeChange } from '../../src/runtime/editor/changes'
import { it, vi, expect } from 'vitest'

import type { Draft } from '../../src/runtime/types'

vi.mock( '../../src/runtime/editor/pages', () => ({ getSiteApp: () => ({ $i18n: { defaultLocale: 'en' } }) }))

const draft = ( collection: string, id: string, field: string, other: Partial<Draft> = {}) => ({ id, field, base: null, value: '', updatedAt: 1, collection, editorName: 'Ana', ...other }) as Draft

it( 'sums up drafts by where they are', () => {
  languages.value = { news: 'en', about_us_en: 'en', about_us_mk: 'mk', news_mk: 'mk' }
  const page   = { id: 'news/news/bread.md', collection: 'news' }
  const places = groupByPlace([
    draft( 'about_us_en', 'a.yml', 'title' ),
    draft( 'about_us_mk', 'a.yml', 'title' ),
    draft( 'about_us_en', 'a.yml', 'price' ),
    draft( 'site', 'site.yml', 'phone' ),
    draft( 'news', page.id, 'title', { newPage: page }),
    draft( 'news', page.id, '$page' ),
    draft( 'news_mk', 'news_mk/news/bread.md', 'title', { newPage: page })
  ])
  expect( places.map(({ name, drafts }) => [ name, drafts.map( item => item.field ) ])).toEqual([
    [ 'About us', [ 'title', 'price' ]],
    [ 'About us (Macedonian)', [ 'title' ]],
    [ 'Site', [ 'phone' ]],
    // Its texts are a part of the new page
    [ 'News, bread', [ '$page' ]],
    [ 'News, bread (Macedonian)', [ 'title' ]]
  ])
})

it( 'shows a deleted picture or file as one of its own', () => {
  const path  = '/images/0123456789abcdef-1600x900.webp'
  const image = draft( '$images', '0123456789abcdef-1600x900.webp', '$image', { value: { path, action: 'delete' } })
  expect([ getHeading( image ), getImage( image, image.value ), describeBefore( image ) ]).toEqual([ 'Removed', path, undefined ])
  expect( groupByPlace([ image, { ...image, id: 'other' } ]).map(({ name, drafts }) => [ name, drafts.length ])).toEqual([[ 'Pictures', 2 ]])
  const file = draft( '$images', '0123456789abcdef/menu.pdf', '$image', { value: { path: '/files/0123456789abcdef/menu.pdf', action: 'delete' } })
  expect( getImage( file, file.value )).toBeUndefined()
  expect( describeChange( file, file.value )).toBe( 'menu.pdf' )
  expect( groupByPlace([ image, file ]).map( place => place.name )).toEqual([ 'Pictures', 'Files' ])
})
