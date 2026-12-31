import { it, expectTypeOf } from 'vitest'

import type { FieldPath, PathValue } from '../../src/runtime/types'

interface Home {
  id:    string
  meta:  Record<string, unknown>
  hero:  { title: string, subtitle?: string, count: number }
  steps: { title: string }[]
}

it( 'offers fields with a single value and knows their types', () => {
  expectTypeOf<FieldPath<Home>>().toEqualTypeOf<'hero.title' | 'hero.subtitle' | 'hero.count'>()
  expectTypeOf<PathValue<Home, 'hero.count'>>().toEqualTypeOf<number>()
  expectTypeOf<PathValue<Home, 'hero.subtitle'>>().toEqualTypeOf<string | undefined>()
})
