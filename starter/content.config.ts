import { z } from 'zod'
import { defineCollection } from '@nuxt/content'
import { defineAlchemyConfig } from 'nuxt-alchemy/content'

// Everything here can be edited on the site. The type of a field decides how, and its limits are checked.

const home = z.object({
  hero: z.object({
    title:      z.string().min( 1 ).max( 60 ),
    lead:       z.string().max( 200 ).meta({ editor: 'textarea' }),
    button:     z.string().min( 1 ).max( 30 ),
    buttonLink: z.string().min( 1 ).meta({ editor: 'link', title: 'Where the button leads' }),

    // A picture is a path. Its description is a field of its own, so each language can have one.

    photo:      z.string().optional().meta({ editor: 'image', title: 'Photo' }),
    photoAlt:   z.string().max( 160 ).optional().meta({ title: 'Description of the photo' })
  }),
  workshops: z.object({
    title: z.string().min( 1 ).max( 60 ),

    // Editors can add, remove and reorder the items of a list

    items: z.array( z.object({
      id:   z.string(),
      name: z.string().min( 1 ).max( 60 ),
      text: z.string().min( 1 ).max( 400 ).meta({ editor: 'markdown' })
    })).max( 6 ).meta({ title: 'Workshops' })
  })
})

const news = z.object({
  title:     z.string().min( 1 ).max( 80 ),
  date:      z.date().meta({ title: 'Date' }),
  summary:   z.string().max( 200 ).optional().meta({ editor: 'textarea' }),

  // Off hides an article from visitors

  published: z.boolean().default( true )
})

export default defineAlchemyConfig({

  // Pages, with a file for each language. They also get a title and a description for search engines.

  pages: {
    home,
    news: { source: 'news/*.md', schema: news }
  },

  // Texts that belong to no single page, also with a file for each language

  texts: {
    contact: z.object({
      address: z.string().max( 200 ).meta({ editor: 'textarea', title: 'Address' }),
      hours:   z.string().max( 200 ).meta({ editor: 'textarea', title: 'Opening hours' })
    })
  },

  // What is the same in every language

  collections: {
    site: defineCollection({
      type:   'data',
      source: 'site.yml',
      schema: z.object({
        name:   z.string().min( 1 ).max( 40 ).meta({ title: 'Name of the site' }),
        email:  z.email().meta({ title: 'Email' }),
        phone:  z.string().max( 30 ).meta({ title: 'Phone' }),
        price:  z.number().min( 0 ).max( 1000 ).meta({ title: 'Price of a workshop, in euros' }),
        isOpen: z.boolean().meta({ title: 'Workshops can be booked' })
      })
    })
  }

})
