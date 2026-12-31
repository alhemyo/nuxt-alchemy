# Your site

Made with [Nuxt](https://nuxt.com), [Nuxt Content](https://content.nuxt.com) and Alchemy. Its texts, pictures and prices are
edited on the pages themselves.

## Start

You need Node 22.13 or newer.

```bash
npm install
npm run dev
```

Open <http://localhost:3000> and move the mouse to the circle at the right edge. Press **Edit** in the bar that comes out, and
click a text. On your computer, changes are saved in the files in `content`.

**To do** in the bar shows what the example leaves open: a phone number, and an article without a German version.

## Make it yours

| | |
|---|---|
| Colours and fonts | The top of `app/assets/main.css` |
| Pages | `app/pages` |
| What can be edited | `content.config.ts` |
| Texts and pictures | On the site, or in `content` and `public` |
| Menus and other fixed words | `i18n/locales` |

**One language is enough?** Remove the other from `nuxt.config.ts`, with its file in `i18n/locales` and its folder in `content`.
Editors then see nothing about translations.

## Put it online

1. Create a repository on GitHub and push the site to it.
2. Run this. It prepares publishing to GitHub and signing in, for you and your editors:

   ```bash
   npx nuxt-alchemy setup
   ```

3. Deploy the site to a host that runs Nuxt on a server or on functions, such as Netlify, and enter the settings there that the
   setup lists. Static hosting doesn't work.
4. Editors sign in at `/alchemy` on your site.

This says at any time what is still missing:

```bash
npx nuxt-alchemy check
```
