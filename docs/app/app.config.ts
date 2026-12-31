// Notes are quiet, so they don't shout over the text

const note = 'border-default bg-muted text-default dark:text-default [&_code]:text-highlighted dark:[&_code]:text-highlighted [&_code]:border-default'

export default defineAppConfig({
  ui: {
    colors: { neutral: 'zinc' },
    prose:  {
      img:     { slots: { base: 'border border-default' } },
      callout: { variants: { color: { info: { base: note }, warning: { base: note } } } }
    }
  },
  header: { title: 'Alchemy', logo: { favicon: '/favicon.svg' } },
  github: { rootDir: 'docs' },
  seo:    { title: 'Alchemy', description: 'Edit Nuxt Content directly on the page, and publish it to GitHub.' }
})
