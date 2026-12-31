import { writeDraftLinks } from '../../src/runtime/server/utils/publishing-moves'
import { it, vi, expect } from 'vitest'

import type { Change } from '../../src/runtime/server/utils/issues'
import type { StoredDraft } from '../../src/runtime/server/utils/store'

const drafts = vi.hoisted(() => ({ list: [] as unknown[], save: vi.fn() }))

vi.mock( '../../src/runtime/server/utils/drafts', () => ({ getDrafts: () => drafts.list }))
vi.mock( '../../src/runtime/server/utils/store', () => ({ getStore: () => ({ drafts }) }))
vi.mock( '../../src/runtime/server/utils/collections', () => ({ getPath: () => '/news/old', getEditableCollection: () => undefined }))
vi.mock( '#alchemy/collections', () => ({ collections: [] }))

it( 'a page that moves also changes the links in what comes back after an undo', () => {
  const person = { value: 'See [this](/news/old).', updatedAt: 1, editorName: 'Ana', editorEmail: 'ana@example.com' }
  const draft  = { ...person, id: 'a.md', field: 'body', collection: 'news', base: '', assistant: 'Claude', value: 'No link.', kept: { ...person, kept: person } } as StoredDraft
  drafts.list  = [ draft, { ...draft, id: 'b.md', kept: undefined } ]
  writeDraftLinks([ { id: 'old.md', field: '$page', collection: 'news', value: { action: 'move', to: 'new' } } as unknown as Change ])
  const moved = { ...person, value: 'See [this](/news/new).' }
  expect( drafts.save.mock.calls ).toEqual([[ { ...draft, kept: { ...moved, kept: { ...moved, kept: undefined } } } ]])
})
