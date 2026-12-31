# Alchemy

A Nuxt module for editing Nuxt Content directly on the page. You build the site and decide what is editable. The owner
signs in, clicks a text, a price or a photo, sees the change on the real page, and publishes it as a commit to GitHub.

- Drafts that only editors see, on the site's own pages
- Text, rich text, images, files, dates, numbers, switches, dropdowns and lists, set by your content schema
- New pages, copies and deletions, in the collections where you allow it
- Translations, with a mark on everything that isn't translated yet
- No editor code for visitors, and no Git for editors

This is an early version. It was tried with real sign-ins and a real GitHub repository, but not yet on a production site.
Things may still change between versions.

## Start

You need Nuxt 4, Nuxt Content 3.17 or newer and Node 22.13 or newer. The site has to run on a server or on serverless
functions, such as those of Netlify and Vercel.

A small site to start from:

```bash
npx nuxt-alchemy new my-site
```

Or add it to a site you have:

```bash
npm install nuxt-alchemy @nuxt/content zod
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: [ '@nuxt/content', 'nuxt-alchemy' ],
  content: { experimental: { sqliteConnector: 'native' } } // the database that comes with Node
})
```

```ts
// content.config.ts
import { z } from 'zod'
import { defineAlchemyConfig } from 'nuxt-alchemy/content'

export default defineAlchemyConfig({
  pages: {
    home: z.object({ title: z.string().max( 60 ) })
  }
})
```

```vue
<script setup lang="ts">
const { Editable } = await useAlchemyPage( 'home' )
</script>

<template>
  <Editable as="h1" field="title" />
</template>
```

In a new Nuxt site, put `<NuxtPage />` in `app/app.vue` first. Start the site, move the mouse to the right edge, press **Edit** and click **Add title**.

## Documentation

- **Get started:** [Introduction](docs/content/docs/1.start/1.introduction.md), [How it works](docs/content/docs/1.start/2.how-it-works.md),
  [Installation](docs/content/docs/1.start/3.installation.md), [Your first page](docs/content/docs/1.start/4.first-page.md)
- **Make it editable:** [Fields](docs/content/docs/2.build/1.fields.md), [Lists](docs/content/docs/2.build/2.lists.md),
  [Rich text](docs/content/docs/2.build/3.rich-text.md), [Images and files](docs/content/docs/2.build/4.images-and-files.md),
  [Links](docs/content/docs/2.build/5.links.md), [Pages](docs/content/docs/2.build/6.pages.md),
  [Settings](docs/content/docs/2.build/7.settings.md), [Languages](docs/content/docs/2.build/8.languages.md)
- **Go online:** [Connect GitHub](docs/content/docs/3.publish/1.publishing.md), [Invite your editors](docs/content/docs/3.publish/2.signing-in.md),
  [Deploy](docs/content/docs/3.publish/3.going-live.md), [Where drafts are kept](docs/content/docs/3.publish/4.drafts.md)
- **[Guide for editors](docs/content/docs/4.editors/1.first-steps.md)**, without any code
- **Reference:** [Configuration](docs/content/docs/5.reference/1.configuration.md), [Components](docs/content/docs/5.reference/2.components.md),
  [Functions](docs/content/docs/5.reference/3.functions.md), [Environment variables](docs/content/docs/5.reference/4.environment.md),
  [Commands](docs/content/docs/5.reference/5.commands.md), [When something is off](docs/content/docs/5.reference/6.when-something-is-off.md)

## Work on Alchemy

```bash
npm install
npm run dev:prepare
npm run dev

npm test
npm run typecheck
```

- **`playground`** is for trying things out.
- **`starter`** is what `nuxt-alchemy new` copies, so don't start it there. Its `gitignore` has no dot, because npm would leave the
  file out. The copy gets the right name.
- **`docs`** is the documentation site, made with Docus and edited with Alchemy itself. Run `npm --prefix docs install` once, then
  `npm run docs`.
- **`notes`** has [the design](notes/design.md), which explains how it all works, and [Editing rich text](notes/markdown.md).

Changes are welcome as pull requests. [How to contribute](CONTRIBUTING.md) has the details, and [Security](SECURITY.md) how to report
a security problem in private.

## License

[MIT](LICENSE)
