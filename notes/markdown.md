# Editing rich text

Status: built, 27 December 2026. It covers step 4 of the [build order](design.md#build-order), images included,
which come next. Publishing was tested against a stand-in for GitHub, not yet on a real repository.

A rich text is a text with formatting. It can be the text of a Markdown page, or one field of a YAML file. Either
way, **what the developer defined as one field is one piece for the owner:** one editor, one draft, one Undo,
however many paragraphs it has.

## What the owner sees

The owner presses **Edit** and clicks the text, which becomes editable in the site's own design.

- **One continuous text.** Enter starts a paragraph, Backspace joins two, and a selection can span several.
- **Clicking elsewhere saves it.** Esc brings back what was stored.
- **A small popover** with bold, italic, link, lists, headings, quote and picture. A new kind applies to everything
  selected.
- **One entry under Publish,** which shows only the parts that changed, before and after.
- **Code.** A block of code is typed in like in a code editor: Enter goes to the next line, Tab adds two spaces, and what
  looks like formatting stays as it is. The popover then has its language and its file name. A line with three backticks
  starts a new block, and arrow down at the end leaves it.
- **Locked parts.** A table or one of the site's own components looks the way visitors see it, and
  stays in its place inside the text. Selecting it offers to add a paragraph above or below.
- **Pasting** keeps only the formatting from the popover.

## What the developer writes

### A Markdown page

```vue
<Editable as="h1" :doc="page" field="title" />

<EditableContent :doc="page" />
```

`EditableContent` replaces `ContentRenderer` and gives visitors the same HTML, without editor code. The page has to
be loaded with `useEditableDocument`, and its collection listed in `alchemy.collections`. The schema needs nothing
extra.

### A field

```ts
answer: z.string().max( 400 ).meta({ editor: 'markdown' })
```

```vue
<Editable as="div" :doc="item" field="answer" />
```

- It works in YAML files, in the fields at the top of a Markdown file, and in the items of a list. There, a change
  is a part of the list's one draft.
- Use a tag that may hold paragraphs, such as `div` and not `p`.
- The formatting is simple: paragraphs, lists, bold, italic and links. Headings, quotes and code are for pages.
- `max()` counts the characters of the Markdown, signs included.
- The server turns the Markdown into what the page shows, so visitors don't download a parser.
- With a slot, `value` is the Markdown itself.
- A list of single values, such as `z.array( z.string() )`, can't hold rich text. Use a list of groups.

### Which one to use

A page with a layout of its own is easiest as one YAML file, with a field for each part. A Markdown file suits a
page that mostly is one long text, such as an article.

## What can be edited

| Editable | Shown, but locked | Not included |
|---|---|---|
| Paragraphs and line breaks | Custom components, with everything in them | Creating, renaming or deleting pages |
| Headings, levels 2 to 4 | Tables | Editing inside components |
| Lists, also nested | Raw HTML | Adding components |
| Quotes | Footnotes | |
| Bold, italic and links | Images with attributes, such as `{.wide}` | |
| Images, but no new ones in a field | Code inside lists, quotes and components | |
| Code blocks, but no new ones in a field | | |

- **Inside a paragraph,** a small component, a footnote mark, inline code or crossed-out text stays as it is. The
  words around it can be edited.
- **Locked parts can't be changed, moved or deleted.** The editor refuses it, and so does the server.
- **Comments for developers** in the file stay where they are. Owners don't see them.

## Languages

The same rule as everywhere: the whole text is always on the page, and falls back to the main language.

- **No translation yet:** the page shows the original text. While editing, all of it is marked "Not translated yet".
- **Translating** starts from the original text. After the first save it counts as translated as a whole, even if
  some paragraphs still are in the main language.
- **A translation is its own text.** A paragraph that is added to the original later doesn't show up in it.

## How it works

1. **The original file.** Nuxt Content doesn't keep where a paragraph came from. The build stores the text of every
   editable Markdown file in the server part of the site, not in what visitors can download.
2. **Blocks.** Behind the scenes, the server splits a text into blocks: a paragraph, a list, a component. Each one is
   an exact piece of the file.
3. **Editing.** The browser gets the text as structured data. Locked parts come as placeholders, so nothing in them
   can be changed. The typing is handled by ProseMirror, which only loads for editors.
4. **Saving.** The browser sends the whole text. The server matches it with the stored one, block by block, and
   writes only what changed. It accepts only the formatting above and safe links, writes the Markdown itself, and
   reads the result again to make sure that it says the same.
5. **Preview.** The server parses the text with the same settings as the build.
6. **Publishing** goes the way that exists: newest version from GitHub, compare, one commit. Paragraphs that nobody
   changed stay byte for byte the same, so commits are small.

A changed paragraph follows the style of the one it replaces, and then of the text, such as `*` or `_` for italic.

**Conflicts** are still found by paragraph. If someone changed another paragraph on GitHub, both changes are kept. If
it was the same one, the editor chooses, and sees only the paragraphs in question. The choice counts for all of
them; the rest of both changes is kept either way.

**Two editors at once:** if someone else saved the same text first, a save is refused with a message, and what was
typed stays on the page.

## Known limits

- **Plugins.** Settings for Markdown in `nuxt.config.ts` are used for drafts too. Changes made in build hooks can't
  be, so a draft may look slightly different until the next build.
- **Code blocks** keep their colours from the build. After a change, the lines that are still the same keep theirs, and
  the others get them with the next deploy.
- **Large articles** were not measured.
- **Phones.** The layout was checked on a small screen, but typing wasn't tried on a real phone.
