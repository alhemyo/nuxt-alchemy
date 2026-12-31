import { hideGenerated, showGenerated } from '../../src/runtime/server/utils/generated'
import { z } from 'zod'
import { findGenerated } from '../../src/titles'
import { validateValue } from '../../src/runtime/server/utils/changes'
import { it, expect, describe } from 'vitest'
import { isSafeLink, completeLink } from '../../src/runtime/shared/links'
import { addPageFields, getFieldRules } from '../../src/schema'

describe( 'links', () => {
  it( 'allow this site, websites, mail and phone numbers only', () => {
    expect([ '/news', '#faq', './a', 'https://a.example', 'mailto:a@b.co', 'tel:+38970' ].every( isSafeLink )).toBe( true )
    expect([ 'javascript:alert(1)', '//evil.example', 'data:text/html,x', '/a b', '', null ].some( isSafeLink )).toBe( false )
  })
  it.each([
    [ ' example.com/a ', 'https://example.com/a' ],
    [ 'ana@example.com', 'mailto:ana@example.com' ],
    [ '/news', '/news' ],
    [ 'news', 'news' ]
  ])( 'complete %j to %j', ( typed, address ) => {
    expect( completeLink( typed )).toBe( address )
  })
  it( 'are checked in a field too', () => {
    const schema = { type: 'string', editor: 'link', isOptional: true }
    expect( validateValue( schema, 'link', 'example.com' )).toEqual({ value: 'https://example.com', problem: undefined })
    expect( validateValue( schema, 'link', 'javascript:alert(1)' ).problem ).toContain( 'Use an address' )
    expect( validateValue( schema, 'link', '' )).toEqual({ value: null, problem: undefined })
  })
})

describe( 'values nobody wrote', () => {
  const build = ( source: string, content: object ) => ({ id: 'a.md', ...content, meta: { tag: 1, alchemy: findGenerated( 'a.md', source, content ) } })
  it( 'are kept apart from what the file says, and follow the page', () => {
    const page   = build( '---\ntitle: Ours\nseo:\n  title: For search\n---\nHello', { title: 'Ours', description: 'Hello', seo: { title: 'For search', description: 'Hello' } })
    const hidden = hideGenerated( page )
    expect( hidden ).toMatchObject({ title: 'Ours', description: null, seo: { title: 'For search', description: null }, meta: { tag: 1 } })
    expect( showGenerated( hidden )).toEqual([ 'description', 'seo.description' ])
    expect( hidden ).toEqual({ ...page, meta: { tag: 1 } })
  })
  it( 'give way to a written one, also for search engines', () => {
    const hidden = hideGenerated( build( 'Hello', { title: 'A', description: 'Hello', seo: { title: 'A', description: 'Hello' } }))
    Object.assign( hidden, { title: 'New', description: 'Written' })
    expect( showGenerated( hidden )).toEqual([ 'seo.title', 'seo.description' ])
    expect( hidden ).toMatchObject({ title: 'New', description: 'Written', seo: { title: 'New', description: 'Written' } })
  })
  it( 'leave data alone', () => {
    const data = { id: 'a.yml', title: null }
    expect( showGenerated( hideGenerated( data ))).toEqual([])
    expect( data ).toEqual({ id: 'a.yml', title: null })
  })
})

it( 'gives every page a title and a description to edit, and keeps the project\'s own', () => {
  const getRules = ( schema: z.ZodType ) => addPageFields( getFieldRules( 'news', { originalSchema: schema } as never, () => {}))
  expect( getRules( z.object({ date: z.date() }))).toMatchObject({ required: [ 'title', 'date' ], properties: { title: { type: 'string' }, date: {}, description: { editor: 'textarea' } } })
  expect( getRules( z.object({ title: z.string().max( 5 ), description: z.string().max( 9 ) })).properties ).toMatchObject({ title: { maxLength: 5 }, description: { maxLength: 9 } })
})
