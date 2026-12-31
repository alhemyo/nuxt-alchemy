import { z } from 'zod'
import { getFieldRules } from '../../src/schema'
import { it, vi, expect, describe } from 'vitest'
import { checkValue, findFieldSchema } from '../../src/runtime/server/utils/schema'
import { getFieldKind, getFieldDefinitions } from '../../src/runtime/server/utils/definitions'

import type { DefinedCollectionWithSchema } from '../../src/runtime/config/content'

function convert( schema: unknown, warn = vi.fn()) {
  return getFieldRules( 'test', { originalSchema: schema } as DefinedCollectionWithSchema, warn )
}

describe( 'schema', () => {
  it( 'finds nested fields and nothing else', () => {
    const rules = convert( z.object({ hero: z.object({ title: z.string() }) }))
    expect( findFieldSchema( rules, 'hero.title' )?.type ).toBe( 'string' )
    for ( const field of [ 'hero.nope', 'nope', 'constructor', '__proto__', 'hero.title.length', '' ])
      expect( findFieldSchema( rules, field )).toBeUndefined()
  })
  it( 'explains problems in plain words', () => {
    const rules = convert( z.object({ title: z.string().min( 1 ).max( 5 ), price: z.number().gt( 0 ).multipleOf( 5 ) }))
    const title = findFieldSchema( rules, 'title' )!
    const price = findFieldSchema( rules, 'price' )!
    expect( checkValue( title, 'text', 'Bread' )).toBeUndefined()
    expect( checkValue( title, 'text', 'Breads' )).toBe( 'Too long. Use at most 5 characters.' )
    expect( checkValue( title, 'text', '' )).toBe( 'This text can\'t be empty.' )
    expect( checkValue( price, 'number', 0 )).toBe( 'Too low. Use more than 0.' )
    expect( checkValue( price, 'number', 7 )).toBe( 'Use a multiple of 5.' )
  })
  it( 'reads every way to write a date, with its limits', () => {
    const rules = convert( z.object({ a: z.date(), b: z.iso.date(), c: z.coerce.date(), d: z.date().min( new Date( '2027-01-01' )).max( new Date( '2027-12-31' )), e: z.date().optional() }))
    for ( const field of [ 'a', 'b', 'c', 'd', 'e' ])
      expect( getFieldKind( findFieldSchema( rules, field ))).toBe( 'date' )
    const limited = findFieldSchema( rules, 'd' )!
    expect( checkValue( limited, 'date', '2027-06-01' )).toBeUndefined()
    expect( checkValue( limited, 'date', '2028-01-01' )).toBe( 'Choose 2027-12-31 or an earlier date.' )
    expect( checkValue( limited, 'date', '2027-02-29' )).toBe( 'Choose a valid date.' )
  })
  it( 'accepts exact moments only', () => {
    const at = findFieldSchema( convert( z.object({ at: z.iso.datetime() })), 'at' )!
    expect( checkValue( at, 'datetime', '2027-03-01T17:30:00Z' )).toBeUndefined()
    for ( const value of [ '2027-03-01', '2027-03-01T17:30', '2027-02-30T17:30:00Z', '2027-03-01T25:00:00Z', 'soon', '', 5 ])
      expect( checkValue( at, 'datetime', value )).toBe( 'Choose a valid date and time.' )
  })
  it( 'keeps a time as it is written when the schema says so', () => {
    const rules = convert( z.object({ at: z.iso.datetime({ local: true }), more: z.string().check( z.iso.datetime({ local: true })), exact: z.iso.datetime() }))
    expect( getFieldDefinitions( rules ).map(({ kind, isAsWritten }) => [ kind, isAsWritten ])).toEqual([[ 'datetime', true ], [ 'datetime', true ], [ 'datetime', undefined ]])
    const at = findFieldSchema( rules, 'at' )!
    expect( checkValue( at, 'datetime', '2027-03-01T17:30' )).toBeUndefined()
    for ( const value of [ '2027-03-01', '2027-03-01T17:30:00Z', '2027-02-30T17:30', '2027-03-01T25:00', '' ])
      expect( checkValue( at, 'datetime', value )).toBe( 'Choose a valid date and time.' )
  })
  it( 'accepts time zones that exist', () => {
    const zone = findFieldSchema( convert( z.object({ zone: z.string().meta({ editor: 'timezone' }) })), 'zone' )!
    expect( checkValue( zone, 'timezone', 'Europe/Skopje' )).toBeUndefined()
    for ( const value of [ 'Skopje', 'Mars/Olympus', '', 5 ])
      expect( checkValue( zone, 'timezone', value )).toBe( 'Choose a time zone from the list.' )
  })
  it( 'offers only fields it can edit, with readable names', () => {
    const rules = convert( z.object({ openingDay: z.iso.date(), at: z.iso.datetime(), zoned: z.iso.datetime({ offset: true }), unclear: z.iso.datetime({ local: true }), tags: z.array( z.string()), either: z.union([ z.string(), z.number() ]), big: z.bigint(), hero: z.object({ subTitle: z.string().meta({ editor: 'textarea' }) }) }))
    expect( getFieldDefinitions( rules ).map(({ kind, label }) => [ kind, label ])).toEqual([[ 'date', 'Opening day' ], [ 'datetime', 'At' ], [ 'datetime', 'Zoned' ], [ 'datetime', 'Unclear' ], [ 'list', 'Tags' ], [ 'textarea', 'Hero, sub title' ]])
  })
  it( 'knows which values can be removed', () => {
    const rules = convert( z.object({ a: z.string(), b: z.string().optional(), c: z.date().nullable(), d: z.iso.date().nullish().meta({ title: 'D' }), e: z.enum([ 'x', 'y' ]).nullable(), f: z.number().default( 1 ) }))
    expect( getFieldDefinitions( rules ).map(({ kind, canRemove }) => [ kind, canRemove ])).toEqual([[ 'text', false ], [ 'text', true ], [ 'date', true ], [ 'date', true ], [ 'select', true ], [ 'number', true ]])
    expect( findFieldSchema( rules, 'd' )).toMatchObject({ title: 'D', isNullable: true, isOptional: true })
  })
  it( 'describes lists and the fields of their items', () => {
    const rules = convert( z.object({
      faq:  z.array( z.object({ id: z.string(), question: z.string(), more: z.object({ day: z.date().optional() }) })).min( 1 ).max( 5 ),
      tags: z.array( z.string().max( 5 )).optional(),
      deep: z.array( z.object({ inner: z.array( z.string()) })),
      half: z.array( z.object({ a: z.string(), b: z.bigint() }))
    }))
    expect( getFieldDefinitions( rules )).toMatchObject([
      { kind: 'list', field: 'faq', min: 1, max: 5, canAdd: true, fields: [{ field: 'question' }, { field: 'more.day', canRemove: true }] },
      { kind: 'list', field: 'tags', canAdd: true, fields: [{ kind: 'text', field: '', label: 'Tags' }] },
      { kind: 'list', field: 'half', canAdd: false }
    ])
    expect( findFieldSchema( rules, 'faq.q1.question' )?.type ).toBe( 'string' )
    for ( const field of [ 'faq.q1.id', 'faq.q1.nope', 'deep.x.inner.y' ])
      expect( findFieldSchema( rules, field )).toBeUndefined()
  })
  it( 'keeps the rules for addresses', () => {
    const rules  = convert( z.object({ web: z.httpUrl(), any: z.url(), old: z.string().url().max( 60 ).nullish(), own: z.url({ protocol: /^ftp$/, hostname: /example\.com$/ }), list: z.array( z.httpUrl()) }))
    const accept = ( field: string, value: string ) => checkValue( findFieldSchema( rules, field )!, 'text', value ) === undefined
    for ( const field of [ 'web', 'any', 'old', 'list.0' ]) {
      expect( accept( field, 'https://example.com/a?b=c#d' )).toBe( true )
      for ( const value of [ 'javascript:alert(1)//https:', 'JavaScript:alert(1)', ' javascript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'vbscript:x', 'example.com', '' ])
        expect( accept( field, value )).toBe( false )
    }
    expect([ accept( 'any', 'mailto:a@example.com' ), accept( 'web', 'mailto:a@example.com' ), accept( 'web', 'http://localhost' ) ]).toEqual([ true, false, false ])
    expect([ accept( 'own', 'ftp://example.com' ), accept( 'own', 'https://example.com' ), accept( 'own', 'ftp://example.org' ) ]).toEqual([ true, false, false ])
  })
  it( 'warns about rules that cannot be checked', () => {
    const warn = vi.fn()
    convert( z.object({ title: z.string().max( 5 ) }), warn )
    expect( warn ).not.toHaveBeenCalled()
    convert( z.object({ title: z.string().refine( text => text !== 'x' ) }), warn )
    expect( warn ).toHaveBeenCalledOnce()
  })
})
