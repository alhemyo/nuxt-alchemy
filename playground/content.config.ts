import { z } from 'zod'
import { defineCollection } from '@nuxt/content'
import { defineAlchemyConfig } from '../src/runtime/config/define'

const home = z.object({
  hero: z.object({
    title:   z.string().min( 1 ).max( 60 ),
    lead:    z.string().max( 200 ).meta({ editor: 'textarea' }),
    eyebrow: z.string().max( 40 ),

    // An image is a path. Its description is a field of its own, so each language can have one.

    photo:    z.string().optional().meta({ editor: 'image', title: 'Photo' }),
    photoAlt: z.string().max( 160 ).optional().meta({ title: 'Description of the photo' })
  }),
  visit: z.object({
    title: z.string().min( 1 ).max( 60 ),
    hours: z.string().max( 120 )
  }),
  faq: z.array( z.object({
    id:       z.string(),
    question: z.string().min( 1 ).max( 100 ),
    answer:   z.string().min( 1 ).max( 400 ).meta({ editor: 'markdown' }),
    updated:  z.date().optional().meta({ title: 'Last checked' })
  })).max( 5 ).meta({ title: 'Questions' }),

  // A file to download, such as a PDF

  prices:     z.string().optional().meta({ editor: 'file', title: 'Price list' }),

  // Words, so they belong to the page and not to the shared values. Each language has its own.

  notice:     z.string().max( 120 ).optional().meta({ title: 'Course notice' }),

  // Not shown on the page itself, so it is edited in the page details

  noticeLink: z.string().optional().meta({ editor: 'link', title: 'Page the notice links to' }),
  topics: z.array( z.object({
    id:   z.string(),
    name: z.string().min( 1 ).max( 30 )
  })).min( 1 ).max( 6 ).meta({ title: 'Course topics' })
})

// Editors can add, copy and delete these. The form for a new one asks for the title and the date.

const news = z.object({
  title:   z.string().min( 1 ).max( 80 ),
  date:    z.date().meta({ title: 'Date' }),
  summary: z.string().max( 200 ).optional().meta({ editor: 'textarea' }),

  // Off hides an article from visitors. The switch is in the page details.

  published: z.boolean().default( true )
})

export default defineAlchemyConfig({

  // Every page also gets a title and description for search engines, and files for each language of the site

  pages: {
    home,

    // Markdown pages. Everything besides the text is a field, like above.

    story: { source: 'story.md', schema: z.object({ title: z.string().min( 1 ).max( 60 ) }) },

    // Many pages of the same kind, one file each

    news:  { source: 'news/*.md', schema: news }
  },
  collections: {

    // Values used across the site. Edited under "Whole site", and only read everywhere else.

    site: defineCollection({
      type:   'data',
      source: 'site.yml',
      schema: z.object({
        courseStart: z.date().min( new Date( '2026-01-01' )).meta({ title: 'Next baking course', description: 'The homepage counts down to this day.' }),
        coursePrice: z.number().min( 0 ).max( 500 ).meta({ title: 'Course price in euros' }),
        seats:       z.number().int().min( 0 ).max( 40 ).meta({ title: 'Free seats' }),
        isBooking:   z.boolean().meta({ title: 'Online booking' }),
        season:      z.enum([ 'spring', 'summer', 'autumn', 'winter' ]).meta({ options: 'seasons' }),

        // An exact moment. Alchemy adds the time zone of the site to these settings for it.

        openEvening: z.iso.datetime().meta({ title: 'Open evening' }),

        // Stays as it is written, so no time zone is involved

        market:      z.iso.datetime({ local: true }).optional().meta({ title: 'Next market' }),

        // Not in the content file yet, so the owner can add them

        bookUntil:   z.date().optional().meta({ title: 'Last day to book' }),

        // Can be removed, but the file keeps saying that there is none

        discount:    z.number().min( 1 ).max( 50 ).nullable().meta({ title: 'Discount in percent' })
      })
    })
  }
})
