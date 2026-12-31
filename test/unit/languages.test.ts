import { fillMissing } from '../../src/runtime/server/utils/translations'
import { it, expect, describe } from 'vitest'
import { findLanguages, findDifferences } from '../../src/languages'

import type { JsonSchema } from '../../src/runtime/types'
import type { DefinedCollectionWithSchema } from '../../src/runtime/config/content'

// Nuxt Content only sets a prefix for patterns

function define( include: string, prefix = '' ) {
  return { source: [{ include, prefix, cwd: '' }] } as unknown as DefinedCollectionWithSchema
}

const text = { type: 'string' }

const schema: JsonSchema = {
  type:       'object',
  required:   [ 'title', 'group', 'list', 'tags' ],
  properties: {
    note:  text,
    title: text,
    tags:  { type: 'array', items: text },
    group: { type: 'object', required: [ 'lead' ], properties: { lead: text, extra: text } },
    list:  { type: 'array', items: { type: 'object', required: [ 'id', 'name' ], properties: { id: text, name: text, hint: text } } }
  }
}

describe( 'findLanguages', () => {
  it( 'groups collections, with the main language under either name', () => {
    expect([ ...findLanguages([ 'home', 'site' ], { home: define( 'home.yml' ), home_mk: define( 'mk/home.yml' ), site: define( 'site.yml' ) }, [ 'en', 'mk' ]) ]).toEqual([
      [ 'home', { group: 'home', locale: 'en', idPrefix: '' } ],
      [ 'home_mk', { main: 'home', group: 'home', locale: 'mk', idPrefix: 'mk/' } ],
      [ 'site', {} ]
    ])
    const both = findLanguages([ 'home' ], { home_en: define( 'en/**', '/en' ), home_pt_BR: define( 'pt-BR/**', '' ) }, [ 'en', 'pt-BR' ])
    expect([ ...both ]).toEqual([
      [ 'home_en', { group: 'home', locale: 'en', idPrefix: 'en/' } ],
      [ 'home_pt_BR', { main: 'home_en', group: 'home', locale: 'pt-BR', idPrefix: '' } ]
    ])
  })
  it( 'finds none in a site with one language', () => {
    expect([ ...findLanguages([ 'home' ], { home: define( 'home.yml' ) }, [ 'en' ]) ]).toEqual([ [ 'home', {} ] ])
  })
  it( 'refuses a missing language and files in other places', () => {
    expect(() => findLanguages([ 'home' ], { home: define( 'home.yml' ), home_mk: define( 'mk/home.yml' ) }, [ 'en', 'mk', 'sq' ])).toThrow( 'Add "home_sq"' )
    expect(() => findLanguages([ 'home' ], { home: define( 'home.yml' ), home_mk: define( 'mk/start.yml' ) }, [ 'en', 'mk' ])).toThrow( '"mk/home.yml"' )
  })
  it( 'notices different fields', () => {
    const other = { ...schema, properties: { title: text } }
    const main  = { name: 'a', schema, sources: [] }
    expect( findDifferences([ main, { name: 'b', main: 'a', schema: other, sources: [] }, { name: 'c', main: 'a', schema: structuredClone( schema ), sources: [] } ]).map( item => item.name )).toEqual([ 'b' ])
  })
})

describe( 'fillMissing', () => {
  const original = { title: 'T', note: 'N', tags: [ 'a' ], group: { lead: 'L', extra: 'E' }, list: [{ id: 'x', name: 'X', hint: 'H' }, { id: 'y', name: 'Y' }] }
  const fill     = ( document: object ) => ({ document, missing: fillMissing( document, original, { name: 'a', schema, sources: [] }) })
  it( 'fills every field that has no value, also those that can be removed', () => {
    const { missing, document } = fill({ note: null, group: null })
    expect( document ).toEqual({ ...original, note: 'N' })
    expect( missing.sort()).toEqual([ 'group.extra', 'group.lead', 'list.x.hint', 'list.x.name', 'list.y.name', 'note', 'tags', 'title' ])
  })
  it( 'takes the items of a list, and their order, from the main language', () => {
    const { missing, document } = fill({ title: '', note: 'n', tags: [], group: { lead: 'l', extra: 'e' }, list: [{ id: 'z', name: 'Z' }, { id: 'y', name: 'y' }, { id: 'x', name: null }] })
    expect( document ).toEqual({ title: '', note: 'n', tags: [], group: { lead: 'l', extra: 'e' }, list: [{ id: 'x', name: 'X', hint: 'H' }, { id: 'y', name: 'y' }] })
    expect( missing ).toEqual([ 'list.x.name', 'list.x.hint' ])
  })
  it( 'never shares objects with the original', () => {
    const { document } = fill({})
    ;( document as typeof original ).list[0]!.name = 'changed'
    expect( original.list[0]!.name ).toBe( 'X' )
  })
})
