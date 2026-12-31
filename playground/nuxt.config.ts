export default defineNuxtConfig({
  css:               [ '~/assets/main.css' ],
  modules:           [ '@nuxt/content', '@nuxtjs/i18n', '../src/module' ],
  alchemy:           { pages: [ 'news' ], settings: [ 'site' ] },
  content:           { experimental: { sqliteConnector: 'native' } },
  devtools:          { enabled: false },
  telemetry:         false,
  i18n:              {
    locales:               [ { code: 'en', name: 'English', file: 'en.json' }, { code: 'mk', name: 'Македонски', file: 'mk.json' } ],
    defaultLocale:         'en',
    detectBrowserLanguage: false
  },
  compatibilityDate: '2026-12-01'
})
