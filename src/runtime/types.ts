import type { Collections } from '@nuxt/content'

declare global {

  /** Content in several languages, by the name without its language. Nuxt fills it for each project. */

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface AlchemyLanguages {}

  /** Names of the site's settings, with what Alchemy adds to them. Nuxt fills it for each project. */

  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface AlchemySettings {}

}

/** Every collection, and every group of collections with the same content in several languages. */

export type EditableCollections = Collections & AlchemyLanguages

export type EditableName = keyof EditableCollections

/** The collections in `alchemy.settings`. */

export type SettingsName = keyof AlchemySettings & EditableName

/** The values of settings, with the time zone where Alchemy keeps it. */

export type SettingsValues<K extends SettingsName> = EditableCollections[K] & AlchemySettings[K]

/** Identifies the content file a document came from. */

export interface DocumentRef {
  id:         string
  collection: string
}

/** Tells an item of a list where in its document it is, such as `faq.k3x9`. */

export interface ItemRef extends DocumentRef {
  path?:     string
  /** One of the site's settings, which are only changed there. */
  isShared?: boolean
  /** Loaded as one of many, so the page isn't about it. */
  isListed?: boolean
}

/** Compares a document, or an item of a list, with the main language. */

export interface Translation {
  /** Paths that show the main language, because they aren't translated yet. */
  missing?:  string[]
  /** The same fields in the main language. */
  original?: Record<string, unknown>
}

/** A page of the site that a link can go to. */

export interface SitePage {
  path:      string
  title:     string
  /** Whether only editors can open it. */
  isHidden?: boolean
}

/** Something on the site that still needs an editor: a text to write or translate, a picture or a link. */

export interface PageTask {
  kind:   'fill' | 'link' | 'describe' | 'translate'
  /** Where it is. Several fields for a translation, one for anything else. */
  fields: string[]
  /** The words that show an editor what it is about. */
  quote?: string
  /** What to look for inside the field: some words, or the address of a picture or a link. */
  cue?:   string
  /** The picture without a description. */
  image?: string
  /** What became of the page a link goes to. */
  state?: 'hidden' | 'deleted'
}

/** A page, or a group of settings, in one language. */

export interface ContentPage extends DocumentRef {
  /** Name of the collection, without a language. */
  name:      string
  /** Address without a language. Only known for Markdown pages. */
  path?:     string
  title?:    string
  /** Missing for content that is the same in every language. */
  locale?:   string
  /** One of the site's settings, which are edited under "Whole site". */
  isShared?: boolean
  /** Whether only editors can see it. */
  isHidden?: boolean
}

/** A link that shows the drafts to people who can't sign in. */

export interface PreviewLink {
  key:       string
  expiresAt: number
}

/** Everything that is left to do on a page. */

export interface TodoPage extends ContentPage {
  tasks:        PageTask[]
  /** One of several pages of a kind, and nothing of it is translated. */
  isUntouched?: boolean
}

/** A field, or a paragraph of a longer text, that has the words someone looks for. */

export interface FoundPlace {
  field:    string
  /** As they are written there. */
  words:    string
  after:    string
  before:   string
  /** How often the same words are in the text before this paragraph. */
  index?:   number
  /** Whether it was found in the address of a link. */
  isLink?:  boolean
  /** The whole address, for a link inside a text. */
  address?: string
}

export interface FoundPage extends ContentPage {
  places: FoundPlace[]
}

/** The switch that decides if visitors see a page, in the document that has it. */

export interface PageVisibility extends DocumentRef {
  isPublished?: boolean
}

/** Content behind the page an editor has open. */

export interface PageDetails {
  /** Name of the collection, without a language. */
  name:        string
  /** Whether it was found by the address of the page. */
  isOwn:       boolean
  document:    EditableDocument<Record<string, unknown>>
  visibility?: PageVisibility
}

/** A content document, with its reference attached for editors only. */

export type EditableDocument<T> = T & {
  /** Languages it is written in, the main one first. Only for content in several languages. */
  $locales?: string[]
  $alchemy?: DocumentRef & Translation & {
    /** Paths of values that nobody wrote, such as a description taken from the text. */
    generated?: string[]
    isShared?:  boolean
    isListed?:  boolean
  }
}

/** A page in a list, with whatever other fields the project has. */

export interface ListedPage {
  id?:        string
  path:       string
  title?:     string
  $alchemy?:  Pick<DocumentRef, 'id'>
  published?: boolean | null
}

/** Fields Nuxt Content manages itself. They describe the file, not its content. */

type SystemField = 'id' | 'stem' | 'path' | 'body' | 'meta' | 'extension' | `$${string}` | `__${string}`

/** How to sort a list of documents, by field. */

export type ListOrder<T> = Partial<Record<Exclude<keyof T & string, 'id' | 'body' | 'meta'>, 'asc' | 'desc'>>

/** Values that fit in one control. */

export type FieldValue = string | number | boolean

/** Which control a field gets. Follows from its type in the schema. */

export type FieldKind = 'text' | 'date' | 'file' | 'link' | 'image' | 'number' | 'switch' | 'select' | 'textarea' | 'datetime' | 'markdown' | 'timezone' | 'list'

/** Dot paths of every editable field in a document, such as `hero.title`. Lists have their own paths. */

export type FieldPath<T> = {
  [K in Exclude<keyof T & string, SystemField>]:
    NonNullable<T[K]> extends FieldValue
      ? K
      : NonNullable<T[K]> extends readonly unknown[]
        ? never
        : NonNullable<T[K]> extends object
          ? `${K}.${FieldPath<NonNullable<T[K]>>}`
          : never
}[Exclude<keyof T & string, SystemField>]

/** Dot paths of every list in a document, such as `faq`. */

export type ListPath<T> = {
  [K in Exclude<keyof T & string, SystemField>]:
    NonNullable<T[K]> extends FieldValue
      ? never
      : NonNullable<T[K]> extends readonly unknown[]
        ? K
        : NonNullable<T[K]> extends object
          ? `${K}.${ListPath<NonNullable<T[K]>>}`
          : never
}[Exclude<keyof T & string, SystemField>]

/** Type of one item in the list at a dot path. */

export type ListItem<T, P extends string> = NonNullable<PathValue<T, P>> extends readonly ( infer Item )[] ? Item : never

/** Type of the value at a dot path. */

export type PathValue<T, P extends string> =
  P extends `${infer K}.${infer Rest}`
    ? K extends keyof T ? PathValue<NonNullable<T[K]>, Rest> : never
    : P extends keyof T ? T[P] : never

/** The parts of JSON Schema Alchemy uses, with a few additions of its own. */

export interface JsonSchema {
  enum?:        string[]
  $ref?:        string
  type?:        string | string[]
  anyOf?:       JsonSchema[]
  items?:       JsonSchema
  title?:       string
  $defs?:       Record<string, JsonSchema>
  format?:      string
  minimum?:     number
  maximum?:     number
  minItems?:    number
  maxItems?:    number
  required?:    string[]
  multipleOf?:  number
  properties?:  Record<string, JsonSchema>
  definitions?: Record<string, JsonSchema>
  description?: string
  default?:     unknown

  // Rules of `z.url()` that JSON Schema has no words for, each as a pattern and its flags

  protocol?:    [ source: string, flags: string ]
  hostname?:    [ source: string, flags: string ]

  // A day and a time without a time zone, from `z.iso.datetime({ local: true })`

  isLocal?:     boolean

  // Set by the project with `.meta({ editor: 'textarea' })`, `'markdown'`, `'image'`, `'file'` or `'link'`

  editor?:      string

  // A picture for shared links, which all have the same size

  isForSharing?: boolean

  // Names for the values of an enum, or where to find them in the site's own texts

  options?:     string | Record<string, string>

  // Whether a value can be left out, or be null. Read from the schema around the field.

  isOptional?:  boolean
  isNullable?:  boolean

  // JSON Schema has no limits for dates

  minDate?:     string
  maxDate?:     string

  [keyword: string]: unknown
}

export interface EditableSource {
  /** Name of the files in a production build. Only for sources with Markdown. */
  asset?:  string
  /** Folder on this computer. Known in development only. */
  cwd:     string
  /** The same folder, seen from the project. */
  folder:  string
  prefix:  string
  include: string
  exclude: string[]
}

export interface EditableCollection {
  name:      string
  schema:    JsonSchema
  sources:   EditableSource[]
  /** Whether a page of the site is loaded from it with `useAlchemyPage`. */
  isPage?:   boolean
  /** Whether editors can add and delete pages. */
  hasPages?: boolean

  // Only for content in several languages. `main` is missing for the main language itself.

  main?:     string
  group?:    string
  locale?:   string
  idPrefix?: string
}

/** What the browser sends to change one field. It never names a file. */

export interface FieldChange extends DocumentRef {
  field:    string

  // Null removes the value

  value:    FieldValue | null

  // Null when the field had no value yet

  previous: FieldValue | null
}

/** What the browser sends to add, remove, restore or move one item of a list. */

export type ListChange = DocumentRef & { field: string } & (
  | { action: 'add', value: unknown }
  | { action: 'remove', item: string, previous?: FieldValue }

  // Here, `item` is the key that came with the answer when it was removed

  | { action: 'restore', item: string }

  // Without `before`, the item moves to the end

  | { action: 'move', item: string, previous?: FieldValue, before?: string }
)

/** A piece of formatted text, in the form ProseMirror uses. */

export interface BlockContent {
  type:     string
  text?:    string
  attrs?:   Record<string, string | number | boolean | null>
  marks?:   TextMark[]
  content?: BlockContent[]
}

export interface TextMark {
  type:   'em' | 'link' | 'strong'
  attrs?: { href: string, title: string | null }
}

/** A part of a parsed page, as Nuxt Content renders it. */

export interface PageNode {
  tag?:      string
  type:      string
  value?:    string
  props?:    Record<string, unknown>
  children?: PageNode[]
}

/** How a code block is coloured. */
export interface CodeColors {
  /** Classes of the whole block. */
  look:   string
  /** Classes of a part, with the letters it starts and ends at. */
  pieces: [ from: number, to: number, look: string ][]
}

/** A Markdown text as editors see it. */

export interface EditableText {
  /** The whole text, with a placeholder for each part that only a developer can change. */
  doc:            BlockContent
  /** What follows the text, such as footnotes. */
  rest:           PageNode[]
  /** Of each code block, in the order of the text. */
  colors:         CodeColors[]
  /** What those parts look like, by their key. */
  locked:         Record<string, PageNode[]>
  /** Changes with the text, so a save can tell when someone else was faster. */
  version:        string
  /** Whether it still shows the main language. */
  isUntranslated: boolean
}

/** What visitors see of the Markdown fields of a document or an item, by path. */

export interface Rendered {
  $rendered?: Record<string, PageNode>
}

/** What the browser sends to change a whole text: the one of a page, or a Markdown field. */

export interface TextEdit extends DocumentRef {
  field:   string
  content: BlockContent
  version: string
}

/** A text as it was stored. */

export interface SavedText {
  text:     EditableText
  /** The Markdown, or null when it was removed. */
  value:    string | null
  /** What visitors would see. */
  rendered: PageNode
}

/** What the editor needs to know to show a control. */

export interface FieldDefinition {
  min?:       string | number
  max?:       string | number
  kind:       FieldKind
  help?:      string
  step?:      number
  field:      string
  label:      string
  options?:   string[]
  labels?:    string | Record<string, string>
  canRemove?: boolean

  // Only for a picture in shared links

  isForSharing?: boolean

  // Only for a day and a time that mean the same everywhere, so no time zone is involved

  isAsWritten?: boolean

  // Only for a list. A list of single values has one field, without a name.

  canAdd?:    boolean
  fields?:    FieldDefinition[]
}

/** A page that editors can copy or delete, described in the main language. */

export interface PageInfo extends DocumentRef {
  /** Address on the site, without a language. */
  path:      string
  /** The last part of the address. */
  slug:      string
  title:     string
  /** Not published yet, so another address counts right away. */
  isNew:     boolean
  /** The last part of the address it gets once that is published. */
  newSlug?:  string
  locale?:   string
  /** Visitors see the page until this is published. */
  isDeleted: boolean
}

/** A collection where editors can add pages. */

export interface PageCollection {
  name:      string
  /** Its name without a language. */
  group:     string
  /** Start of the address of its pages, such as `/news/`. */
  folder:    string
  /** What a new page needs, the title first. */
  fields:    FieldDefinition[]
  canCreate: boolean
}

/** An image an editor can choose. */

export interface GalleryImage {
  path:    string
  /** Where the content shows it. Missing for one that was just uploaded. */
  uses?:   ImageUse[]
  /** Uploaded, but not on the site yet. */
  isDraft: boolean
  /** An upload that nothing uses, and that isn't published. */
  canDelete?: boolean
}

/** A place where the content shows a picture. */

export interface ImageUse {
  /** Name of the collection, without a language. */
  name:         string
  title?:       string
  /** One of the site's settings. */
  isShared?:    boolean
  description?: string
}

/** What a field was, and what it became. */

export interface ContentChange extends DocumentRef {
  field: string
  base:  unknown
  value: unknown
}

/** One version of the site's content, as the history lists it. */

export interface HistoryEntry {
  name:        string
  /** Whether the editor who asks published it. */
  isOwn:       boolean
  picture?:    string
  /** What changed, in the words of who published it. */
  summary:     string
  version:     string
  publishedAt: number
}

/**
 * What became of a change since: changed again, back to what it was before, or nothing an editor can undo.
 */

export type HistoryState = 'locked' | 'undone' | 'changed'

export interface HistoryChange extends ContentChange {
  /** Missing when the site still has it as it was published. */
  state?: HistoryState
}

/** A value that only editors see. */

export interface Draft extends ContentChange {
  updatedAt:  number
  editorName: string

  // Known in the list of drafts only: whether the one who asks made it, the page it is on when that is new, and
  // the picture of who made it

  isOwn?:         boolean
  newPage?:       DocumentRef
  /** What the assistant calls itself, when it made this for the editor. */
  assistantName?: string
  /** Who wrote something here before the assistant did, which comes back when this is undone. */
  replaced?:      { name: string, isOwn: boolean }
  editorPicture?: string
}

/** A draft to publish, as the editor saw it, with a decision when someone else changed the same field. */

export interface PublishRequest extends DocumentRef {
  field:     string
  updatedAt: number

  // Which version to keep, given the other one the editor was shown

  choice?:   'mine' | 'theirs'
  theirs?:   unknown
}

/** Why a draft can't be published. With `theirs`, the editor can choose between two versions. */

export interface PublishIssue extends DocumentRef {
  field:   string
  /** Only the parts of a long text that differ, in plain words. */
  parts?:  { mine: string, theirs: string }
  theirs?: unknown
  message: string
}

/** One thing the check found: right, worth a look, or wrong. */

export interface Finding {
  mark:        '✓' | '!' | '✗'
  text:        string
  /** What nobody started with yet, or what a new site doesn't need. The bar doesn't call for it. */
  canWait?:    boolean
  /** Whether `npx nuxt-alchemy setup` takes care of it. */
  needsSetup?: boolean
  /** Can't be checked from here, so it is always said. */
  isReminder?: boolean
}

export interface CheckGroup {
  title:    string
  findings: Finding[]
}
