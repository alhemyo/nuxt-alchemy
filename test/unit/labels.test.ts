import { isText } from '../../src/runtime/shared/definitions'
import { it, vi, expect } from 'vitest'
import { getLabel, getOptionLabel, describeValue } from '../../src/runtime/editor/values'
import { getFieldDefinitions } from '../../src/runtime/server/utils/definitions'

const texts = { 'seasons.spring': 'пролет' } as Record<string, string>
const site  = vi.hoisted(() => ({ hasTexts: true }))

vi.mock( '#imports', () => ({
  useNuxtApp: () => site.hasTexts ? { $i18n: { t: ( key: string ) => texts[key], te: ( key: string ) => key in texts } } : {}
}))

function describeSeason( options?: string | Record<string, string> ) {
  const season = { type: 'string', enum: [ 'spring', 'winter' ], options }
  return getFieldDefinitions({ type: 'object', properties: { season } })[0]!
}

it( 'names options with the texts of the site, or shows the value', () => {
  const definition = describeSeason( 'seasons' )
  expect([ 'spring', 'winter' ].map( option => getOptionLabel( definition, option ))).toEqual([ 'пролет', 'winter' ])
  expect( describeValue( definition, 'spring' )).toBe( 'пролет' )
  site.hasTexts = false
  expect( getOptionLabel( definition, 'spring' )).toBe( 'spring' )
})

it( 'takes names from the schema, or none at all', () => {
  expect([ 'spring', 'winter' ].map( option => getOptionLabel( describeSeason({ spring: 'Spring' }), option ))).toEqual([ 'Spring', 'winter' ])
  expect( getOptionLabel( describeSeason(), 'spring' )).toBe( 'spring' )
})

it( 'asks for a translation of words only', () => {
  const fields = getFieldDefinitions({ type: 'object', properties: { day: { type: 'string', format: 'date' }, name: { type: 'string' }, long: { type: 'string', editor: 'textarea' }, seats: { type: 'number' }, isOpen: { type: 'boolean' }, season: { type: 'string', enum: [ 'spring' ] } } })
  expect( fields.filter( isText ).map(({ field }) => field ).sort()).toEqual([ 'long', 'name' ])
})

it( 'names a collection in plain words', () => {
  expect([ 'blog_posts', 'howItWorks', 'faq', 'FAQ' ].map( getLabel )).toEqual([ 'Blog posts', 'How it works', 'Faq', 'FAQ' ])
})
