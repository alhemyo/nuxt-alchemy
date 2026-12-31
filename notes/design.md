# Alchemy: design

Status: draft, 28 December 2026. Steps 1 to 3 of the [build order](#build-order) are built: editing
text, dates, numbers, switches, choices and lists on the page, translations, signing in with Google or GitHub, shared drafts, private
previews and publishing to GitHub. So are [editing rich text](markdown.md), [images](#images), and [adding and deleting pages](#pages). Not tried for real yet: a site on a real host.

Alchemy is an open source Nuxt module that lets a site owner edit content directly on the site.
Developers build the site in code and choose what is editable. The owner signs in, gets an editing
layer over the real pages, sees changes as they make them, and publishes without a developer.

Sections marked **Proposed** go beyond what has been agreed so far. Unsettled points are in
[Open questions](#open-questions).

## Goals

- The owner edits text, images and lists where they appear on the page.
- Editing and previewing are the same thing: drafts render in the site's own components.
- Visitors get the normal server-rendered page, with no editor code, markers or drafts.
- Git remains the source of truth, so content has history and stays portable.
- Developers get typed components and field autocompletion.

## Not goals

- Replacing WordPress. Owners do not change layouts, design or content types.
- Replacing Nuxt Content, which still handles parsing, querying and rendering.
- Depending on Nuxt Studio or its internals.

## Decisions

| Topic | Decision | Reason |
|---|---|---|
| Structure | Schema first, in code | Content survives layout changes, and types and validation come from one place |
| Field types | Set in the schema, never on the component | A shared value means the same on every page, and the server can check it |
| Marking content | Explicit components with a document and field path | A plain string does not know where it came from |
| Stored format | YAML and Markdown | Readable, clean diffs, native to Nuxt Content |
| Source of truth | Git | History, rollback, no lock-in |
| Drafts and preview | Hidden refs on GitHub, or a database | The server can render drafts before they are published |
| Where work happens | On the Nuxt server | One trusted place to clean, validate, resize and store |
| Login | Google and GitHub | Neither needs a mail service. An email link can follow |
| Draft ownership | Shared by all editors, showing who made each change | Owners work on one version of the site |
| Owner accounts | No GitHub account needed | Owners should never see Git |

## Developer experience

### Schema

Alchemy builds on the collections in `content.config.ts`. Where a plain type doesn't say enough, `.meta()` does:

```ts
const home = z.object({
  hero: z.object({
    title: z.string().max(80),
    image: z.string().optional().meta({ editor: 'image' }),
    imageAlt: z.string().optional(),
  }),
  faq: z.array(z.object({
    id: z.string(),
    question: z.string(),
    answer: z.string(),
  })),
})
```

Page, section, field (`home.hero.title`) is the recommended naming convention. It is not derived from
where a component is placed. Shared content, such as contact details, gets its own document.

If a developer uses a field that is not in the schema, the dev tools offer to add it.

Alchemy converts the project's original schema itself instead of reading Nuxt Content's converted copy.
Nuxt Content 3.17.1 can bring its own Zod 3.25, which silently drops limits such as `max( 60 )` from
schemas written with a newer Zod. Zod 4 projects need version 4.2 or newer; older ones stop with an error.

### Field types

The type of a field in the schema decides its control:

| Schema | Control |
|---|---|
| `z.string()` | Text, edited in place |
| `z.string().meta({ editor: 'textarea' })` | Long text with line breaks, edited in place |
| `z.string().meta({ editor: 'markdown' })` | [Rich text](markdown.md#a-field) with paragraphs, lists, bold, italic and links, edited in place |
| `z.string().meta({ editor: 'image' })` | [Image](#images), from the gallery or uploaded |
| `z.string().meta({ editor: 'file' })` | [File to download](#files), such as a PDF |
| `z.string().meta({ editor: 'link' })` | [Link](#page-details-and-links), to a page of the site or any address |
| `z.date()` or `z.iso.date()` | Date picker |
| `z.iso.datetime({ local: true })` | Date and time picker, saved as it was typed |
| `z.iso.datetime()` | Date and time picker, for an exact moment |
| `z.number()` | Number field |
| `z.boolean()` | Switch |
| `z.enum([ … ])` | Dropdown |
| `z.array( … )` | List, see [Lists](#lists) |

- `.meta({ title, description })` sets the label and the explanation next to the control.
- Other types, such as unions, are shown but can't be edited yet.
- Dates are stored as a calendar day, such as `2027-03-01`, without a time zone that could shift them.
- `z.iso.datetime({ local: true })` is the normal choice for a time. It stays as it was typed, such as
  `2027-01-10T18:00`, and no time zone is involved.
- `z.iso.datetime()` is an exact moment, saved in UTC. Editors enter it in the time zone of the site, wherever they
  are themselves, and pages should format it in that zone too. A time that clocks skip
  in spring is refused, and of one that happens twice in autumn, the first is used.
- The time zone is a field of the first settings that are the same in every language, and only there when the site
  has exact moments. `nuxt dev` writes the one of the developer's computer into the file, and creates
  `content/site.yml` when there are no settings. Editors change it under "Whole site". Checks and builds never write.
- History shows times by the clock of the editor.
- A field without a value shows nothing to visitors, while editors get an "Add" prompt. Saving adds the
  field to the content file, at the end of its group. Alchemy refuses this for groups written on one line
  (`{ a: 1 }`) and for groups reused elsewhere in the file.
- The schema also decides whether a value can be removed:

| Schema | What an editor can do |
|---|---|
| `z.iso.date()` | Change it, never remove it |
| `z.iso.date().optional()` | Remove it, which deletes its line from the content file |
| `z.iso.date().nullable()` | Remove it, which writes `null` and keeps the line |

With `.nullish()`, the line is deleted. Emptying a text that may be removed is the same as removing it.

### Lists

```vue
<EditableList v-slot="{ item }" :doc="home" field="faq" as="ul" item-as="li">
  <Editable as="h3" :doc="item" field="question" />
  <Editable as="p" :doc="item" field="answer" />
</EditableList>
```

Editors add, remove and reorder items, with buttons or by dragging. `min()` and `max()` on the list set its
limits. A new item starts with its labels as example text, ready to be typed over. If a field can't start that way, such as
a required image, a small form asks for it first. A list of single values, such as
`z.array( z.string() )`, works the same way: show `{{ item }}` in the slot.

- **Ids:** every object in a list has an `id`, so a change reaches the right item after someone reordered the
  list. Alchemy creates it, and writes missing ones to the file when the list changes. Editors never see it.
- **Single values** have no id. They are found by position, and refused when another value is there by now.
- **Removing** happens at once, with **Undo** for a moment. The server keeps the removed item until then, with everything
  editors can't see.
- **Drafts:** a list is one draft, so undoing it under Publish covers all its changes. Every save names one item, so editors who
  change different items at the same time keep both changes.
- **Files:** items keep their exact text, and a comment above an item moves along with it.
- **Not supported:** lists inside lists. An item that needs a field without a control can't be added, only
  edited.
- Rules written as code, such as `refine()`, can't be checked when someone edits. Alchemy warns about them
  when it starts.

### Shared values

A value used in several places gets its own document, and pages calculate from it as usual:

```ts
const site = await useAlchemySettings( 'site' )
const daysLeft       = computed(() => getDaysUntil( site.value.courseStart ))
```

Saving updates the document in the browser and loads the page's data again, so every result follows.
Collections named in `alchemy.settings` also appear under **Settings**, **Whole site**. That is where values
are edited that no page shows directly.

Results that depend on today's date go stale on cached and prerendered pages. Calculate those in the
browser, for example inside `<ClientOnly>`.

### Languages

Every language has its own collection and its own file. All of them use one schema, so a project describes them once and
`defineAlchemyConfig` makes the rest, `home` and `home_mk` here:

```ts
// content.config.ts
export default defineAlchemyConfig({ pages: { home, news: { source: 'news/*.md', schema: news } }, texts: { banner } })
```

- **The languages** are those of the i18n module, with its default language as the main one. They have one place, so the site
  and its content can't have different ones. A new language there is all that is needed: no file moves, and its texts show
  the main language until someone translates them.
- **`alchemy.locales`** replaces them, for content that exists in fewer languages than the site, or a site without an i18n
  module. The build warns about a language that the site doesn't have.
- **Collections written by hand** for each language still work.

The page asks for `home`. With `@nuxtjs/i18n` it gets the language of the page. Without it, pass `locale`:

```ts
const { page } = await useAlchemyPage( 'home' )
```

- **Main language:** may be called `home` or `home_en`, so a site can add a language without moving files.
  A dash in a language becomes an underscore: `home_pt_BR`.
- **Places:** a translation is in the folder of its language, at the same place as the original. The build stops
  when a language or place doesn't match.
- **Shared values** stay in one collection, such as `site`. Prices, dates and switches belong there, because a
  switch that is missing from a translation counts as off, and a default counts as translated.
- **Words never belong in shared values,** also not in a list. With only one version, a translation would show
  up in every language. Put them in the page's own collection.
- **Missing translations:** every text is always on the page. Without a translation, it shows the original from the
  main language. While editing, each one is marked "Not translated yet", in its place. Visitors see no mark.
  Dates, numbers, switches and choices have nothing to translate. They follow the main language without a mark,
  until someone sets another value.
  Nuxt Content makes up a missing title from the file name. In a translation, Alchemy removes it again.
- **Values that can be removed** work the same way. Removing one in a translation brings back the original. To have
  it nowhere, remove it in the main language.
- **Lists:** the main language decides which items there are, and their order. A translation holds only the fields
  that are translated, and its items belong to the original by `id`, so give them one in files written by hand.
  An item that only a translation has isn't shown, because it can't be told from one that was removed in the main
  language. A list of single values has no ids, so it is translated as a whole.
- **New files:** the first change to a page without a translation creates its file, for now in development only.

- **Choices:** the file keeps one value for every language, such as `spring`. The page translates the word with
  the site's own texts: ``{{ t( `seasons.${value}` ) }}``.
- **Options in the editor** use the same texts when the schema says where they are:
  `z.enum([ 'spring', 'autumn' ]).meta({ options: 'seasons' })`. They follow the language of the page. An option
  without a translation shows its value. A site without `@nuxtjs/i18n` can name them in the schema instead:
  `options: { spring: 'Spring' }`.
- **The rest of the editor is in English only**, including the names of fields.

Not included yet: a note when the original changed after its translation.

### Loading a document

**Proposed.** Pages load editable content through Alchemy:

```ts
// In a page
const { page } = await useAlchemyPage( 'home' )

// In a project's own server endpoint
const home = await getEditableDocument(event, 'home')
```

This wrapper is necessary. After the first page load, Nuxt Content's `queryCollection` runs in the
browser against a downloaded copy of the collection. That copy comes from the build, so it knows
nothing about drafts or newly published changes. Alchemy's version always asks the server.

A list of pages works the same way: `useEditableDocuments( 'news', { order: { date: 'desc' }, limit: 10 })` in a page,
and `getEditableDocuments( event, 'news', … )` on the server. It combines the build with what was published since, and
with drafts for editors. Pages without the sorted value come last.

For editors, the document also carries its collection and id, so components can refer back to it. A
server endpoint that reshapes a document must keep that reference.

### Components

```vue
<Editable as="h1" :doc="home" field="hero.title" class="text-4xl" />

<EditableImage :doc="home" field="hero.image" alt-field="hero.imageAlt" />

<EditableList :doc="home" field="faq" v-slot="{ item }">
  <Editable as="h3" :doc="item" field="question" />
</EditableList>
```

- `as` sets the HTML tag. Classes and attributes are passed through.
- `field` autocompletes from the document type, and a wrong path fails type checking.
- `EditableImage` is for image fields, and `EditableList` accepts only list fields.
- The schema decides the editor. See [Field types](#field-types).
- A slot on `Editable` shows the value in another way, such as a formatted date. The field then opens a
  control instead of being edited in place.
- For visitors, `Editable` renders only the tag and its content.

## Owner experience

1. The owner signs in and returns to the site. A thin line along the right edge has a bump with their picture. A slim bar
   slides out of it, with **Edit**, **Find**, **Publish**, **To do** and **Settings**.
2. While editing, whatever can be changed has a faint outline. All of them light up for a moment when editing starts, and on every
   page after that. The outline is stronger on hover and on keyboard focus.
   A small pale pencil in the corner says what the outline means. It is only a sign, not a button.
3. Text is edited in place. Anything else, such as an image, a date or a choice, opens a small popover beside it. There is no
   Save button.
4. Changes save as drafts, and the owner sees them on every page they visit. Right after a change, **Undo** shows beside it
   for a moment, and then **Redo**. See [Undo and To do](#undo-and-to-do).
5. **Publish** lists what changed, before and after, with an undo for each. Changes are grouped by who made them, and
   each has a tick. An editor's own are ticked, those of others only when the editor says so. A new page and its texts
   go together; its translations can follow later.
6. A **summary** comes next: every change in full, by page, with who made it and when. The owner has to say in a few words what they changed.
   Above it is what is [worth another look](#check-before-publishing).
7. **History** is the other half of the same panel: every publication with who, when and those words, and an undo for each change.

The interface never mentions branches, commits or conflicts. If someone else changed the same content,
the owner sees both versions and picks one.

What fits on the page is edited there and nowhere else. The bar only has the rest. The editor follows the light or dark look
of the device until the owner picks one, and never changes the look of the site.

Shared content shows a notice that the change affects other pages.

## Architecture

Nuxt already gives every project a server, so Alchemy uses it for everything that matters. The browser
only shows the editor and sends a value. The server decides who may edit, cleans and validates text,
sanitizes rich text, checks, resizes and re-encodes images, resolves files, stores drafts and publishes.

```text
Visitor ─> Nuxt server ─> published content ─────────────> page
Editor  ─> Nuxt server ─> published content + drafts ────> page + markers + editor

Publish ─> validate ─> commit to Git ─> update published copy ─> clear cache
```

### Rendering

The server checks for a valid editor session on each request. Only then does it merge drafts, add
markers and load the editor after hydration.

The session is read from the request's own cookie every time and never kept in `event.context`. Nitro
removes cookies before it renders a page for its cache, but passes the context on, so a remembered
editor would put drafts into the public cache. A test covers this.

Responses to editors are sent with `Cache-Control: private, no-store` and must bypass every server and
CDN cache, in both directions: a draft must not reach visitors, and an editor must not be handed a
cached visitor page.

A cache or CDN that ignores cookies cannot tell editors and visitors apart. Cached and prerendered pages
are therefore the same for everyone, and the editor loads the drafts from an uncached endpoint once the
page is open. The editor briefly sees the published version first.

Two limits for projects that load content through their own endpoints:

- An endpoint with a cache rule always returns published content, so its fields can't be edited.
- `getEditableDocument` must not be called inside `defineCachedFunction`. That cache doesn't know about
  sessions and would store an editor's drafts for everyone.

### Database

With `alchemy.drafts: 'database'`, and in development. Without it, a site keeps [drafts on GitHub](#drafts-on-github).

The database is a working copy, not a second source of truth. It holds:

- **Drafts:** the changed fields and the version of the file they started from.
- **Published copy:** files published since the running build was made.
- **Images** waiting to be published or deployed.
- **Editors and sessions.**

Alchemy's tables are separate from Nuxt Content's. Nuxt Content serves its collections as a public
download, so a draft stored there would be exposed.

If the published copy is lost, it can be rebuilt from Git. Unpublished drafts and unpublished images
cannot, so the database still needs backups.

A single server uses a SQLite file, through the SQLite built into Node 22.13 and newer. It must be on a
persistent disk, outside the folder that a deploy replaces. Serverless and multi-server hosting keep
drafts on GitHub instead.

### Publishing

**Built,** for text, values and lists in YAML files.

Tried by hand on a real GitHub repository: a new translation file, texts in two files in one commit, comments that
survive, the same change on both sides, a conflict, and an old text restored in Git. The automated tests use a
stand-in that follows GitHub's documented API. Only they cover failures, such as GitHub being down, a lost answer
or a push at the same moment.

1. Check the session, the request's origin, the message, and every draft against the schema again. A draft that changed since
   the editor opened the list is refused.
2. Read the newest version of each file from Git and compare the field with the version the draft started from.
3. Apply all drafts to the newest files and add them as one commit. It is all or nothing.
4. Store the published values, remove the drafts, and clear Nitro's cache.

**Conflicts.** If only other fields changed in Git, the draft goes on top of them. If the same field changed,
nothing is published and the editor chooses between both versions. A choice counts only for the version they
were shown. A list counts as one field. If someone pushes during step 3, GitHub refuses the commit and
publishing starts again from the newer version, up to three times.

**Failures.** Drafts stay until the commit exists. If GitHub's answer gets lost, publishing again finds the
change already there and finishes without a second commit.

**Until the next deploy,** the published values are laid over the content of the running build, for visitors
too. Each one remembers its commit, and every build knows the commit it was made from. When the site starts, it
asks GitHub whether the build contains the publication. If so, the stored value is dropped, and the build's own
content counts. That can be an older text again, when a developer restored it. If GitHub doesn't answer, the site
stays as it was and asks again every minute.

A build finds its commit through Git. Where that isn't possible, such as in a container that only gets the files,
set `NUXT_ALCHEMY_COMMIT`. Without a known commit, only values are compared: something else than before the
publication means that the build is newer. Text restored in Git then doesn't show.

Known limits:

- **`queryCollection` used directly,** such as for search or navigation, shows published changes only after the
  next deploy. Prerendered pages do too.
- **A CDN** keeps its copy until that expires. With several server processes, each has its own memory cache,
  unless the project gives Nitro a shared one.

### History

**Built.** The list is read from the commits of the branch, so Git stays the only record. Only those that Alchemy made are
in it, recognised by their last line, "Published by". What developers change in the code, texts included, isn't an editor's to undo.
Who published something comes from the commit. Their picture comes from Alchemy's database, for this site's own editors.
The editor's message is the title of the commit, on one line after `content:`, which the history leaves out, and the list of changes follows for developers. Signs that GitHub
or a build service would act on, such as `[skip ci]`, `@name` or `#12`, are defused. Older commits without a message are summed up.
Email addresses never leave the server.

- **What a version changed** is found by comparing its files with those of the version before, field by field. A page that
  was added or deleted is one change, with its translations.
- **Undoing** writes a draft of the editor who asks. Nothing is reverted in Git directly, so it is seen on the page, checked and
  published like any change. The browser only names a change; the server reads the old value itself and checks it against
  the schema. What the schema no longer allows can't be undone.
- **Changed since?** Then the editor is asked first. A longer text is an exception: only the undone part is taken out, and
  the question comes up only when that same part changed again.
- **A deleted page** comes back with its translations. Until the site is deployed without it, its address isn't free,
  and Alchemy says to try again later.
- **"Undone"** compares with what editors see now. Just after a developer's push, before the site is deployed, their change
  isn't there yet and counts as undone.

### Pages

**Built.** The automated tests cover publishing against the stand-in for GitHub. It wasn't tried on a real repository yet.

A developer allows editors to add, copy and delete pages for each collection, with `pages: [ 'news' ]`. Otherwise an
editor could delete a page that the site's code needs.

What happens to a page as a whole is one draft, kept for the main language: *create*, with the text of the new file,
*delete*, or *move*, with its [new address](#page-addresses). Everything written on a new page is an ordinary draft on top. Publishing puts it all into one file, in the same
commit as the other drafts.

- **A new page** opens right away with an example title, and its link follows the title until someone sets it. With a
  `published` field, it starts hidden. If another required field can't start with an example, a small form asks for it first.
- **Its language** is the main one, and its translations begin like any other. It can't be left out when its
  translations are published.
- **A copy** takes what the editor sees, drafts included, but only in the main language. Its translations start again, so
  a copy never shows the old text in another language.
- **Undoing a new page** deletes it and everything written on it, so the editor is asked first.
- **A deleted page** goes in all languages. Until that is published, visitors see it, and editors can only bring it back.
  If someone changed one of its files since, publishing asks which one counts.
- **The address of a deleted page** is free again after the next deploy. Until then the build still has the old page, and
  the two can't be told apart.
- **An address that someone else used on GitHub** meanwhile is never overwritten. The editor is asked to choose another.
- **In development without signing in,** all of this changes the content files directly. Only Git can bring those back.

### Page addresses

**Built.** The automated tests cover publishing against the stand-in for GitHub. It wasn't tried on a real repository yet.

The address of a page that editors can add and delete is the name of its file. **This page** has a field for its last part. The
folder, and pages with an address in the code, stay.

- **It waits for Publish.** Until then the page stays where it is, for editors too. Undoing the draft is all it takes to go
  back, as nothing else has changed yet. A page that was never published moves right away.
- **One commit** renames the file in every language, notes the old address in it, and changes the links to it. It starts from
  the newest files, so what someone else changed on GitHub stays. If they moved or deleted the page, publishing says so.
- **Old addresses are in the page's own file,** as `oldAddresses`. There is no list elsewhere to look after, and they go when the page
  is deleted. Only the last part is kept, for all languages. A developer can add some by hand.
- **Visitors go straight to the newest address,** also after several changes. The server answers an old one with a 301 that
  browsers must not keep, because a page can go back to it. A link inside the site that still has the old address works too.
- **Links are found when publishing,** in texts and link fields, in every language. Changes shows on which pages. Links in the
  site's code stay as they are, and so do those written as a whole address with `https://`. What is still a draft is changed too.
- **An old address is taken.** No other page can have it, or old links would lead to the wrong one. The page itself can have it
  back after the next deploy, as until then the build still has the page there.
- **A hidden page** has no old addresses for visitors.
- **In the history,** both files are one change, with whatever else was changed on the page. Undoing it brings the old address back,
  as a draft. Earlier changes find the page where it is now.
- **Limits:** a page whose route has another name than its content folder, such as with translated routes, is only found from links inside
  the site. A page that was prerendered shows its old address until the next deploy.
- **In development without signing in,** the files are renamed directly.

### Pages of the site

**Built.** `useAlchemyPage( 'home' )` says that a page belongs to Alchemy, and nothing else has to.

- **Found in the code.** Nuxt Content reads its collections from `content.config.ts` only, before any page runs, and another
  module can't add to them. So `defineAlchemyConfig` looks for the names in the source files and adds what is missing.
  That is why a name can't be in a variable. A name that is new makes the dev server start again.
- **Fields stay in `content.config.ts`,** as the server checks every change against them. SEO fields are added to every page
  made from data.
- **Files** are created in development only, for the main language, and never written over.
- **SEO is applied by Alchemy,** with a higher priority than what the page sets, and only where an editor wrote something. The
  settings show the page's own words in grey. A translation never borrows them from another language, because the
  page's own title in the right language is better.
- **The picture for shared links** is always a JPEG of 1200 × 630, because not every app shows a WebP or another shape. The
  part that stands out most is kept, and what is transparent becomes white. Pictures narrower than 600 pixels are
  refused. A picture from the gallery is copied into that size, and those copies are not offered for the page itself.
  While none is chosen, the settings show the one the page has now, paler. Unlike the words, a translation uses the
  picture of the main language until it has its own.
- **Languages:** `lang` and `locales` say which language is shown and which ones the page is written in. A site needs them for the
  `lang` attribute, and to keep pages nobody translated out of search engines.
- **Other pages have no bar,** and leaving for one ends editing.
- **Texts on several pages,** such as a banner, are loaded with `useEditableDocument`. They can be edited wherever they are
  shown, but have no title and description, because they are no page.
- **Settings have one place.** `useAlchemySettings` returns values without components. `Editable` with a setting only shows it, and
  warns in development.
- **Translated settings** are shown once, below those that are the same everywhere, with one switch for all of them. It starts with
  the language of the page. A dot marks a language where words still come from the main one. A site with one language has no switch.
- **On the server,** `getAlchemySettings` returns what is published, unless a project asks for drafts.

### Page details and links

**Built.**

**This page** shows the page at the current address, and the fields of everything editable on it that have no place there.
A list counts as shown when it is in an `EditableList`, or when it has a fixed number of items and the page shows every value of them.
Settings are under **Whole site**, and entries of an overview are edited on their own page.

- **Title and description** can be edited on every page, also when the schema doesn't name them. If the schema has
  `seo.title` or `seo.description`, those are shown. While they are empty, the title and text of the page
  appear in grey, as that is what counts then.
- **Only its own.** A page can show parts of other documents, whose title and description don't belong to it. A Markdown page
  is recognised by its address, and data by `useAlchemyPage`.
- **A description nobody wrote** is made by Nuxt Content from the first paragraph. Alchemy marks it while building, so the
  settings show an empty field instead of someone else's words, and the description follows the text while it is edited.
- **The switch "Show on the site"** is the field `published`. It belongs to the main language and counts for
  all. It is an ordinary field with a draft, so visitors notice it only after publishing. A page that exists in one language only has its own.
- **What the switch can't do:** Nuxt Content's own queries, sitemaps and prerendered pages still have the page. Its text is
  in Git and in Nuxt Content's public database. It is for hiding, not for secrets.
- **The link picker** lists pages with content in the language being edited, and pages of the project with a fixed address,
  such as the homepage. Those get their name from the address. Latin letters find Cyrillic titles.
- **Links are plain addresses.** Deleting or hiding a page doesn't change links to it, but the picker says when a page is
  hidden, and **To do** lists the links to fix.

### Undo and To do

- **Undo** takes back one change, right after it was made. The server remembers how the field was, so a first translation is
  missing again and not empty. Every change gets a random key that works once, only for the editor who made it.
- **What was changed again since**, by anyone, or published in the meantime, isn't touched. The editor is told instead.
- **The keys are in memory**, for the last 200 changes. After a restart, a change can still be undone under Publish.
- **Without a sign-in**, on the developer's computer, Undo puts the file back as it was, unless it changed since. The server
  there starts again after each change of a content file, so the last 20 are kept in `.data`, beside the drafts.
- **To do** is worked out when the bar opens, from the content with its drafts. Nothing is stored, and editors can't tick
  anything off: a task is gone when it is done.
- **It lists** texts that aren't translated, pictures without a description, links to pages that were deleted or hidden, and
  placeholders. Fields the schema requires are listed while they are empty. Pages that are hidden can wait.
- **A placeholder** is a word in capitals between square brackets, such as `[OPENING HOURS]`. A project that marks them in
  another way names its own with `alchemy.placeholders`, such as `[ 'TODO', /\?{3}/ ]`, in place of the brackets. `false`
  turns this off.
- **A click** opens the page in its language, with the text ready to type. When there are more, saving one goes to the next.
  What a page doesn't show opens under Settings, and an answer folded in `<details>` unfolds.

### Check before publishing

- **The summary starts with** what To do finds in the ticked changes: a placeholder, an empty field, a new text without a
  translation, a picture without a description, or a link to a page that visitors can't open. A click opens the place, and
  Publish comes back afterwards.
- **It never stops anyone.** An urgent correction can go first, and its translation later.
- **It looks at the site as it will be,** with only the ticked changes. A link to a new page that isn't ticked is a problem, and
  what someone else is still working on is not.
- **It lists what the changes bring,** and what is wrong in a field they touch. Links on other pages to a page that is deleted or
  hidden count too. What was left to do before stays in To do.
- **When there is nothing,** the summary says nothing. When the check itself fails, it says so, and publishing still works.

### Preview link

- **Under Publish,** next to the changes, an editor makes a link for someone who can't sign in, such as a manager who has to
  approve a text. It opens the page the editor is on.
- **It shows the whole site with all drafts,** also those of other editors, as an editor sees it. Deleted pages are gone, and a
  hidden page opens, but isn't listed.
- **It allows no changes.** Whoever opens it gets no editor, only a note in the corner that this isn't published yet, with a
  button to leave.
- **It works for a week.** An editor has one link at a time and can stop sharing it, which ends it at once for everyone. It also
  ends when that editor may no longer edit.

### Assistants

**Built: connecting, reading, and changing as drafts.** Editors connect an assistant they already use, such as Claude, and ask there:
"Translate the missing texts". The site is a connector: a server for the [Model Context Protocol](https://modelcontextprotocol.io/specification/latest).

- **Off by default,** with `alchemy.assistants`. The company behind an assistant receives what it reads, drafts included. Without the
  option, none of the addresses exist.
- **Settings, Assistants** has the address to copy, `/alchemy/assistant`, and what an editor connected. **Disconnect** ends it at once.
- **It sees what its editor sees,** and only content that Alchemy can edit: `list_content`, `read_content`, `find_words` and `list_tasks`.
  What it gets is named field by field, so nothing about people or the server slips in. With drafts on GitHub, a change that still
  waits in someone's browser isn't there yet, which takes a minute at most.
- **`change_content` makes drafts,** up to 50 in one call, also in translations. Every field has a `version`, which it sends back, so
  it can't overwrite what it didn't see. One that is refused doesn't stop the others. With drafts on GitHub, a call is one save.
- **The same checks** as for an editor apply. Markdown is taken apart and written again from what is allowed, so HTML, components and
  unsafe links are refused, and what a developer wrote stays as it is.
- **It can't** publish, add, move or delete pages, change pictures and files, or add and remove items of lists. No tool does.
- **Under Publish,** its drafts have a section of their own, "Your assistant" or "Irina's assistant", with **Undo all**. That undoes what
  the list showed, and nothing newer. Someone who changes one of its drafts makes it theirs.
- **What a person wrote stays.** When an assistant changes a draft of a person, theirs is kept under it (`kept`), also when someone goes
  on with it. The list says so, and undoing brings it back. When GitHub merges the work of both, it counts as the assistant's.
- **Limits:** 60 calls that change something in an hour, for each editor and server, and 500 of its drafts waiting. Then a person has to
  look at them first.
- **An editor can allow reading only,** when the assistant asks for no more (`content:read`, without `content:draft`).
- **ChatGPT** connects in the same way. It describes itself at `https://chatgpt.com/oauth/client.json`. Not tried with ChatGPT itself yet.
- **Both the current standard and the one before are answered,** from 2025-06-18 on. Neither needs the server to remember a session.

### Find

- **Find** looks for words in everything editors can change: texts, numbers, lists and the text of pages, in all languages and
  with the drafts. Capitals, line breaks and the kind of quotes don't matter.
- **It lists** each field, and each paragraph of a long text, once, with the words around it. The language of the open page comes
  first. A page hidden from visitors is marked.
- **A click** opens the place like To do does, with the words selected. Afterwards the list opens again, without what no longer
  has the words.
- **Addresses of links** only count when what is typed looks like one, or like a phone number. Otherwise "news" would also find
  every link to the news.
- **What a developer wrote**, in a component or a locked part of a text, isn't listed, because it can't be changed here.

### Saving files

**YAML and frontmatter:** change only the edited value, keeping comments and key order.

**Markdown:** Nuxt Content's stored tree has no source positions, so edit mode parses the original file
again and records where each block starts and ends. Owners edit the text as a whole. Saving replaces only
the blocks that changed and leaves the rest of the file byte for byte the same. See [Editing rich text](markdown.md).

The editor converts between the Markdown syntax tree and its own document directly, without HTML in
between, because custom components and their props could be lost. It offers only formatting that
Markdown can store. Blocks it does not understand appear locked and are saved back unchanged.

### Images

An image field holds a path, such as `/images/0f3a91c2d4e5b6a7-1600x900.webp`. The project shows it with
`EditableImage`, or with its own component in the slot of `Editable`.

- **Uploads:** JPEG, PNG and WebP up to 20 MB. The browser makes anything over 4 MB smaller first, as hosts such as Netlify
  refuse more than 4.5 MB. After that, the first bytes of the file decide, not its name. No SVG, because it can
  contain scripts, and no moving images. Those a developer put into the project can be chosen.
- **Conversion:** every upload, except pictures for shared links, becomes a new WebP of at most 2400 pixels a side, turned upright. Nothing of the original
  file is kept, such as a photo's location. This needs `sharp`, so build the site on the kind of system it runs on.
- **Names** come from the content, so uploads never overwrite each other and can be cached forever. They include the size,
  and pages keep the space free while an image loads.
- **Alt text** is a field of its own, so every language can have one. The editor asks for it next to the image. Left
  empty, the image counts as decoration. Removing the image removes it too.
- **Drafts:** an upload is kept in the database and served only to editors. When nothing uses it for a month, it is deleted.
- **Publishing** adds the files a text or field needs to the same commit. The site serves them from the database until a
  build contains them.
- **Gallery:** uploads first, then the images in the `public` folder.
- **Deleting:** an upload that isn't published and that no draft shows can be deleted from the gallery, for good. The check
  and the deletion are one step. Undo refuses to bring back a change that showed it. A developer who isn't signed in can
  delete the file of an upload, unless a file of the project names it. Images a developer added can't be deleted here.
- **Deleting a published image** is a draft like any other, and its file goes with the next publication. Publishing refuses
  while the site still shows it, such as when the draft that replaced it is left out. The server can't look into code and
  content that Alchemy doesn't edit, so a build notes which uploads those name, and they stay.
- **Undoing** brings a deleted image back. If its file is gone, it is loaded from the version in Git before it was deleted,
  and the next publication adds it again. If that isn't possible, nothing is undone.
- **Choosing** happens in a dialog in front of the page, the same one everywhere: a grid that scrolls up and down, with
  search and upload on top. It is a native `<dialog>`, so it is in front of everything and keeps the keyboard inside.
- **Cropping** is in the same dialog, with turning, mirroring and light. The browser sends the picture it already shows
  with the numbers of the edit, and the server makes a new image from it. So it works wherever the files are served from,
  and the uncropped one stays in the gallery. One that was never published is deleted after a month without use.
  Drawings and moving images can't be cropped. For shared links, the frame has their shape.
- **Replacing** keeps the description, which was written for the picture before. So the editor asks whether it still fits, and
  on a computer selects it, ready to be typed over. Cropping doesn't ask, as the picture still shows the same.
- **Where an image is used** shows below the gallery, for the one that is chosen. It is worked out when the
  gallery opens, from the content with its drafts. Images in the code of a page aren't found, so it says "in the content".
- **Search:** an upload has no name of its own, so it is found by its description, the titles
  of the pages it is on, and its size. A project's images are found by their file name too.
- **Other websites:** an address a developer wrote stays, but editors can't add one.
- **In a text,** an image can be added, pasted or dropped on Markdown pages. Fields have no images.

### Files

A file field holds a path, such as `/files/0f3a91c2d4e5b6a7/price-list.pdf`. It is for whatever visitors download. The project
shows it as a link, in the slot of `Editable` or behind a text with `link-field`.

- **Uploads:** PDF, DOCX, XLSX and PPTX up to 20 MB. What is in the file decides, not its name. Files with macros or a
  password are refused, and so is anything a browser could run as a page.
- **Unchanged:** other than a picture, a file stays as it is, also what it says about its author.
- **Names** come from the name of the uploaded file, in simple letters. The folder comes from the content, so uploads never
  overwrite each other, and visitors get a clean name.
- **Drafts, publishing and undo** work as for [images](#images), and so does the month after which an unused draft goes.
- **Choosing** happens in the same dialog as for pictures, with a list of names and where each file is used.
- **Links** can lead to a file too, in a link field and in rich text: the button at the end of the address opens the list.
  Nuxt would look for a page at the address of such a link, so a small plugin hands it to the browser.
- **Replacing** a published file leaves the old one at its address, as others may have linked to it.
- **Deleting** follows the rules for [images](#images): one that is published goes with the next publication, only while
  nothing on the site leads to it, and undoing brings it back. Links on other websites can't be known, and stop working.
- The same file uploaded again under the same name is stored once.

### Storage interface

**Built.** Everything Alchemy has to remember between two requests goes through one interface, `Store` in
[`store.ts`](../src/runtime/server/utils/store.ts): drafts, values and files that wait for a build, who published what, sessions,
accounts, preview links and connected assistants. No other code knows where they are kept.

```ts
interface Store {
  save:         () => Promise<conflicts>
  refresh:      () => Promise<void>
  runTogether:  <T>(work: () => T) => T
  memory?:      { read, write }
  drafts:       { list, find, add, save, remove, move }
  published:    { list, add, remove }
  uploads:      { list, find, read, add, publish, remove }
  publications: { find, add }
  versions:     { list, forget }
  sessions:     { find, start, remove }
  accounts:     { list, find, save }
  previews:     { find, findOf, add, removeOf, removeExpired }
  connections:  { find, list, save, remove, removeExpired }
}
```

- **SQLite** is for servers with a disk, and for development, in [`sqlite-store.ts`](../src/runtime/server/utils/sqlite-store.ts). All SQL is there, and
  the tables and their updates are in `database.ts`.
- **GitHub** is the default, in [`github-store.ts`](../src/runtime/server/utils/github-store.ts), described below.
- **A store keeps things and finds them. It decides nothing.** Who may see a draft, or whether two changes conflict, is the same for
  every store.
- **It answers right away,** except when it reads the content of a file. A store on another server has to load what it needs before a
  request starts, and save what changed before it ends. That keeps `runTogether` simple: all steps count or none, and nobody else
  changes anything in between.
- [`store.test.ts`](../test/unit/store.test.ts) describes what a store has to do. Both pass it.

Undo right after a change is kept in the server's memory, unless the store has a `memory` of its own.

### Drafts on GitHub

**Built,** and the default for a live site, as it works on every host. The site needs its GitHub App and nothing else. Without the app,
nobody can sign in, and the server's log says why. In development, drafts stay in a local file, so that trying something out doesn't
end up among the drafts of the real site.

- **Where:** each editor has one hidden ref, `refs/alchemy/<name>`, with a name that says nothing about them. It is no branch, so no
  build starts. It points to a commit with one file for all their changes, and one for each picture. Two editors never write to
  the same place.
- **Encrypted:** with AES-256-GCM and a key made from `NUXT_ALCHEMY_SECRET`, or from the key of the GitHub App. When that key changes,
  unpublished changes can't be read any more, so publish them first.
- **The browser waits:** the server checks each change as always, and hands it back sealed instead of saving it. The browser keeps it in
  `localStorage` and adds it to every request, so pages show it. It can't read or change it, and it only works for the same editor.
- **When it is sent:** ten seconds after the last change, but at most once a minute. Right away for a picture, for publishing, a
  preview link, signing out and opening Changes, and when it gets too long for a header (6,000 characters). Leaving the page tries
  too. Whatever didn't get through is sent on the next visit in the same browser.
- **An answer that got lost** does no harm: every change has an id, and the server knows which ones it has.
- **Two editors, one field:** the second is asked which version stays, in Changes. Texts are combined where that is possible.
- **Saving at the same time:** editors don't wait for each other. Only when two send the same field does the second one wait, so that it
  sees the first and the question comes up.
- **Reading:** a server keeps a copy, and asks GitHub what is new: before a request of an editor when it is older than 3 seconds, and in
  the background for visitors after 10. A function, such as on Netlify, is stopped as soon as it has answered, so there the visitor
  waits for it, but 3 seconds at most. The same goes for the first visitor after a start. Without an answer from GitHub, visitors see what the build has.
- **Sessions** are a sealed cookie. Removing someone from the list ends theirs at once. Signing out deletes the cookie, but a copy of
  it would work until its week is over.

**Known limits:** when two editors send a change of the same field within the same second or two, the later one counts without a
question. And about 165 saves an hour are possible for all editors together, so many pictures or very long texts can reach it.

## Security

The browser is never trusted. Hiding the editor is a convenience, not a protection.

- **Git access:** a GitHub App limited to one repository with content write access. Its credentials
  never leave the server.
- **The setup command:** the app's key goes from GitHub straight to `.env`, which Git must ignore. The page it opens is only
  reachable on the developer's computer, and only accepts an answer with the random code of that run. The app is private to
  the owner of the repository and receives no messages from GitHub.
- **The check command:** it sends the keys only to GitHub and Google, which gave them out, and names what is wrong without showing a value.
  Google is asked with a sign-in that can't succeed. The live site is only read, like any visitor would.
- **Signing in with GitHub** uses the app that publishes. The key it gives for a person could act for them, so it only reads their name and
  addresses, is given back at once, and is never kept. The app stays private to its owner unless they change that.
- **The check in the bar** only exists in development. It is answered by Nuxt itself, beside the site, so no build has it. It gives the
  same sentences as the command, never a value. Services are asked when the bar opens, at most every five minutes, and when the
  check is opened. A dot means that something is wrong. What was never set up doesn't get one.
- **Changes to `nuxt.config.ts`** are made after a yes, and only when the new file loads. It is tried next to the real one first.
- **Login:** Google or GitHub, only for invited email addresses that they have verified. At each of them, an address is tied to the first
  account that uses it, because an address can later belong to someone else. Alchemy has no
  passwords to guess, so it doesn't limit login attempts itself.
- **Sessions:** a random token in an `HttpOnly`, `SameSite=Lax` cookie, `Secure` on HTTPS, for one week.
  The database holds only its hash. Signing out, or removing someone from the list, takes effect at once. With drafts on
  GitHub, [sessions work differently](#drafts-on-github).
- **Preview links:** a random key of 256 bits, which the server looks up on every request. Opening the link moves the key to a
  cookie with the same protection as a session, and out of the address. It only lets someone see drafts: every other endpoint
  still asks for a session. Unlike a session, the key is stored as it is, so an editor can copy the link again. Whoever can read
  the database has the drafts anyway. Anyone who gets the link can use it, so it has to be shared with care.
- **Assistants:** the site is its own sign-in service for them (OAuth 2.1 with PKCE), and who someone is still comes from Google or
  GitHub.
  - An assistant is known by the address where it describes itself, and nothing is loaded from there before an editor is signed in. The
    page that asks shows this address, as the name can be made up. For a program on someone's computer, which can say anything, it says so.
  - People are only sent back to an address that the assistant named there.
  - A code works once, for two minutes. A token works for an hour, for this site only, and the store has nothing but its fingerprint.
    Each token for new tokens works once. When an old one comes back after a minute, someone copied it, and the connection ends. All
    of one connection share a part, so an old one is told from a guess, however long ago it was.
  - Anyone can send a token, so an unknown one never makes the site ask GitHub more than about once a second. Requests are only read up to
    their limit.
  - Nobody is sent to another website by a link alone, only after pressing something.
  - Every request checks that the connection is still there and that its editor may still edit. Unused, it ends after 90 days.
  - Texts of the site could contain orders. The assistant is told not to follow them, but what counts is that it can't change anything.
- **Requests:** every write checks the session and the request's origin.
- **Files:** the browser sends a collection, document id and field, never a file path. The server
  resolves the path and allows only configured collections.
- **Development:** without signing in, edits go to the content files, but only from a page opened on the
  same computer. That code, and the sign-in without an account, are not part of a production build. With `--host`,
  others on the network can look, but not change anything or sign in this way: Nuxt's outer server marks what
  comes from this computer with a secret.
- **Values:** each save and publish is validated against the schema. Rules written as code, such as `refine()`, can't be.
- **Addresses:** `z.url()` and `z.httpUrl()` keep their rules, and refuse addresses that run code, such as `javascript:`.
  A field with `editor: 'link'` allows the same links as rich text. A plain `z.string()` allows any text.
- **Size:** a text has at most 1,000 blocks, because the site waits while versions are compared.
- **Rich text:** the server allows a fixed list of formatting and safe link types (`https`, `mailto`,
  `tel` and internal links). No raw HTML. Locked blocks must be unchanged.
- **Audit:** record who published what and when. The commit credits the editor by name. Their email
  address is left out by default, because the repository may be public.

## Version 1

**Included**

- `Editable`, `EditableImage` and simple, non-nested `EditableList`
- Plain text, links and basic Markdown: paragraphs, headings, lists, bold, italic and links
- One login method and one editor role
- Drafts with live preview, undo and conflict detection
- Image gallery and upload
- Publishing to GitHub

**Added since:** [pages](#pages), [page details and the link picker](#page-details-and-links),
[Undo and To do](#undo-and-to-do), [Check before publishing](#check-before-publishing), [Find](#find).

## Build order

1. **Feel:** `Editable` for plain text, saving to a local YAML file in development. Tests whether editing
   on the page is pleasant and whether the typing works. **Built.** Not included yet:
   adding missing fields to the schema.
2. **Rendering:** sessions, drafts in the database and server-side preview. Tests that drafts never leak
   through a cache. **Built,** with Google login, which was tried
   with a real account. Field types, shared values and lists
   were added after it.
3. **Publishing:** GitHub commits, conflicts and the published copy. **Built,** and tried on
   a real GitHub repository.
4. **Rich content:** [Markdown](markdown.md) and images. **Built.**
5. **Release:** documentation, an example site and a security review. The package is `nuxt-alchemy`, because `alchemy` is
   taken on npm, and its license is MIT.

Step 2 was the riskiest. Its tests cover Nitro's own caches and prerendered pages, but no real CDN yet.

## Tests that must exist

- A visitor's page contains no drafts, markers or editor code, including right after an editor visited it.
- Opening and saving a Markdown file without changes leaves it identical.
- Editing one block changes only that block.
- Saves are refused for unknown fields, disallowed collections, expired sessions and foreign origins.
- Two editors changing the same field get a conflict, not a silent overwrite.

## Open questions

1. **Protected branches.** Some teams do not allow direct commits. Should publishing be able to open a
   pull request instead? It would no longer be instant.
2. **Deploys.** Should each publish trigger a deploy, or should they be grouped?
