import { z } from 'zod'
import { getFieldRules } from '../../src/schema'
import { describeNewPage } from '../../src/runtime/server/utils/definitions'
import { it, expect, describe } from 'vitest'
import { getSlug, getPagePath, getNewPageId } from '../../src/runtime/server/utils/page-ids'

import type { EditableSource } from '../../src/runtime/types'

function describeSchema( schema: z.ZodType ) {
  const { fields, ...rest } = describeNewPage( getFieldRules( 'news', { originalSchema: schema } as never, () => {}))
  return { ...rest, fields: fields.map( field => field.field ) }
}

function getId( include: string, prefix: string ) {
  return getNewPageId({ name: 'news', sources: [{ include, prefix, cwd: '', folder: 'content', exclude: [ '**/draft-*' ] } as EditableSource ] }, 'fresh' )
}

describe( 'describeNewPage', () => {
  it( 'asks for what a page can\'t do without', () => {
    expect( describeSchema( z.object({
      date:    z.date(),
      title:   z.string(),
      note:    z.string().optional(),
      isShown: z.boolean().default( true ),
      price:   z.number().nullable(),
      tags:    z.array( z.string()),
      hero:    z.object({ lead: z.string(), image: z.string().optional() }),
      extra:   z.object({ text: z.string() }).optional()
    }))).toEqual({ fields: [ 'title', 'date', 'hero.lead' ], empty: { price: null, tags: [] }, unfillable: [] })
  })
  it( 'always asks for a title, and names what nobody can fill in', () => {
    expect( describeSchema( z.object({ steps: z.array( z.string()).min( 1 ), map: z.record( z.string(), z.string()) }))).toEqual({ fields: [ 'title' ], empty: {}, unfillable: [ 'steps', 'map' ] })
  })
})

describe( 'getNewPageId', () => {
  it( 'follows the source of the collection', () => {
    expect( getId( 'news/*.md', '/news' )).toBe( 'news/news/fresh.md' )
    expect( getId( 'mk/news/*.md', '/news' )).toBe( 'news/news/fresh.md' )
    expect( getId( '**/*.md', '' )).toBe( 'news/fresh.md' )
  })
  it( 'finds nothing for single files and other types', () => {
    expect( getId( 'about.md', '' )).toBeUndefined()
    expect( getId( 'news/*.yml', '/news' )).toBeUndefined()
  })
})

it( 'reads addresses from ids', () => {
  expect( getPagePath( 'news/news/2.fresh.md' )).toBe( '/news/fresh' )
  expect( getSlug( 'news/news/fresh.md' )).toBe( 'fresh' )
})
