import { it, vi, expect, describe } from 'vitest'
import { languages, definitions } from '../../src/runtime/editor/state'
import { groupSettings, hasUntranslated } from '../../src/runtime/editor/site-settings'

import type { FieldDefinition } from '../../src/runtime/types'

vi.mock( '#imports', () => ({ useNuxtApp: () => ({}) }))

const load = ( collection: string, missing?: string[] ) => ({ $alchemy: { id: `${collection}/a.yml`, collection, missing } }) as unknown as Parameters<typeof hasUntranslated>[0]

describe( 'the settings of the site', () => {
  it( 'are there once, with their languages in order', () => {
    languages.value = { office: 'en', office_mk: 'mk', office_pt_BR: 'pt-BR', footer_en: 'en', footer_mk: 'mk' }
    const groups = groupSettings([ 'site', 'office', 'office_mk', 'office_pt_BR', 'footer_en', 'footer_mk' ].map( name => load( name )))
    expect( groups.map(({ name, documents }) => [ name, documents.map( item => item.locale ) ])).toEqual([
      [ 'site', [ undefined ] ],
      [ 'office', [ 'en', 'mk', 'pt-BR' ] ],
      [ 'footer', [ 'en', 'mk' ] ]
    ])
  })
  it( 'keep a name that only looks like a language, and leave out what can\'t be edited', () => {
    languages.value = {}
    expect( groupSettings([ load( 'made_in_mk' ), {} as never ]).map( group => group.name )).toEqual([ 'made_in_mk' ])
  })
  it( 'need a translation only where there are words', () => {
    const define = ( field: string, kind: string, fields?: object[] ) => ({ field, kind, fields }) as unknown as FieldDefinition
    definitions.value = { office_mk: [ define( 'address', 'text' ), define( 'opened', 'date' ), define( 'team', 'list', [ define( 'name', 'text' ), define( 'since', 'date' ) ]) ] }
    const check = ( ...missing: string[] ) => hasUntranslated( load( 'office_mk', missing ))
    expect([ check(), check( 'opened' ), check( 'team.x.since' ), check( 'address' ), check( 'team' ), check( 'team.x.name' ) ]).toEqual([ false, false, false, true, true, true ])
    expect( hasUntranslated( load( 'office_mk' ))).toBe( false )
  })
})
