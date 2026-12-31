import { z } from 'zod'
import { defineCollection } from '@nuxt/content'
import { defineAlchemyConfig } from '../src/runtime/config/define'

const section = z.object({ title: z.string().max( 60 ), text: z.string().max( 240 ) })

export default defineAlchemyConfig({
  pages: {
    home: z.object({
      title:  z.string().max( 50 ),
      lead:   z.string().max( 140 ),
      start:  z.string().max( 30 ),
      build:  section,
      git:    section,
      points: z.array( z.object({ title: z.string().max( 40 ), text: z.string().max( 140 ) })).max( 9 ),
      end:    section
    })
  },
  collections: {

    // The same as in Docus, so its menu and search find the pages

    docs: defineCollection({
      type:   'page',
      source: { include: 'docs/**', prefix: '/docs' },
      schema: z.object({
        links: z.array( z.object({ label: z.string(), icon: z.string(), to: z.string(), target: z.string().optional() })).optional()
      })
    })
  }
})
