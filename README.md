# Alchemy

Git-based inline content editor for Nuxt apps.

![A heading being edited on the page of a pottery studio](https://alchemy.alhemyos.com/video/editing.webp)

You build the site with Nuxt Content and decide what is editable. The owner signs in, clicks a text, a price or a photo, sees the change on the real page, and publishes it as a commit to GitHub.

- Drafts that only editors see, on the site's own pages
- Text, rich text, images, files, dates, numbers, switches, dropdowns and lists, set by your content schema
- New pages, copies and deletions, in the collections where you allow it
- Translations, with a mark on everything that isn't translated yet
- Assistants such as Claude, which editors can connect to prepare and translate texts, if you allow it. They can't publish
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

- **Get started:** [Introduction](https://alchemy.alhemyos.com/docs/start/introduction), [How it works](https://alchemy.alhemyos.com/docs/start/how-it-works),
  [Installation](https://alchemy.alhemyos.com/docs/start/installation), [Your first page](https://alchemy.alhemyos.com/docs/start/first-page)
- **Make it editable:** [Fields](https://alchemy.alhemyos.com/docs/build/fields), [Lists](https://alchemy.alhemyos.com/docs/build/lists),
  [Rich text](https://alchemy.alhemyos.com/docs/build/rich-text), [Images and files](https://alchemy.alhemyos.com/docs/build/images-and-files),
  [Links](https://alchemy.alhemyos.com/docs/build/links), [Pages](https://alchemy.alhemyos.com/docs/build/pages),
  [Settings](https://alchemy.alhemyos.com/docs/build/settings), [Languages](https://alchemy.alhemyos.com/docs/build/languages)
- **Go online:** [Connect GitHub](https://alchemy.alhemyos.com/docs/publish/publishing), [Invite your editors](https://alchemy.alhemyos.com/docs/publish/signing-in),
  [Deploy](https://alchemy.alhemyos.com/docs/publish/going-live), [Where drafts are kept](https://alchemy.alhemyos.com/docs/publish/drafts),
  [Let assistants help](https://alchemy.alhemyos.com/docs/publish/assistants)
- **[Guide for editors](https://alchemy.alhemyos.com/docs/editors/first-steps)**, without any code
- **Reference:** [Configuration](https://alchemy.alhemyos.com/docs/reference/configuration), [Components](https://alchemy.alhemyos.com/docs/reference/components),
  [Functions](https://alchemy.alhemyos.com/docs/reference/functions), [Environment variables](https://alchemy.alhemyos.com/docs/reference/environment),
  [Commands](https://alchemy.alhemyos.com/docs/reference/commands), [When something is off](https://alchemy.alhemyos.com/docs/reference/when-something-is-off)

## Contribute

Changes are welcome as pull requests. [How to contribute](CONTRIBUTING.md) has the details, and [Security](SECURITY.md) how to report
a security problem in private.

## License

[MIT](LICENSE)
