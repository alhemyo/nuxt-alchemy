export default defineNuxtConfig({

  css:     [ '~/assets/main.css' ],
  modules: [ '@nuxt/content', '@nuxtjs/i18n', 'nuxt-alchemy' ],

  alchemy: {

    // Editors can add, copy and delete these pages

    pages:    [ 'news' ],

    // What editors find under "Whole site"

    settings: [ 'site', 'contact' ]
  },

  // The first language is the main one. To add one, give it a file in `i18n/locales`: its content follows by itself.

  i18n: {
    locales: [
      { code: 'en', name: 'English', file: 'en.json' },
      { code: 'de', name: 'Deutsch', file: 'de.json' }
    ],
    defaultLocale:         'en',
    detectBrowserLanguage: false
  },

  // Uses the database that comes with Node, so there is nothing to compile

  content: { experimental: { sqliteConnector: 'native' } },

  compatibilityDate: '2026-12-01'

})
