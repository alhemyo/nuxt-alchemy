# How to contribute

Thank you for wanting to help. Alchemy accepts changes through pull requests.

## Something is wrong, or missing

Open an issue. For a mistake, say what you did, what happened and what you expected, with the versions of Alchemy, Nuxt and
Nuxt Content. Leave out keys and tokens, also in logs.

Found a security problem? Please don't open an issue. [Security](SECURITY.md) says what to do instead.

## Change something

For anything larger than a small fix, open an issue first, so you don't do work that turns out not to fit.

1. Fork the repository and make a branch from `develop`.
2. Run `npm install` and `npm run dev:prepare`.
3. Try your change in the playground with `npm run dev`.
4. Add or change a test, and the page in `docs` that describes it.
5. Run `npm run typecheck` and `npm test`.
6. Open a pull request into `develop` that says what changes for the people who use Alchemy.

## Branches

- **`main`** is what is released. The documentation site is built from it.
- **`develop`** collects what goes into the next release.
- **`feature/…`** is one for each change, made from `develop`. It goes back there when it is ready, so whatever isn't ready never holds up
  a release.

## What is where

- **`playground`** is for trying things out.
- **`starter`** is what `nuxt-alchemy new` copies, so don't start it there. Its `gitignore` has no dot, because npm would leave the
  file out. The copy gets the right name.
- **`docs`** is the documentation site, made with Docus and edited with Alchemy itself. Run `npm --prefix docs install` once, then
  `npm run docs`.
- **`notes`** has [the design](notes/design.md), which explains how it all works, and [Editing rich text](notes/markdown.md).

## What fits

- **Editing happens on the page.** The panel is for what can't be seen there.
- **Editors aren't developers.** It has to be clear without an explanation.
- **Content stays in the project's own files,** and publishing is a commit.
- **Nothing for one site only.** A site's own needs belong in its settings.

By contributing, you agree that your work is shared under the [MIT license](LICENSE).
