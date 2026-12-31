import { definitions } from '../../src/runtime/editor/state'
import { details, groupFields, loadDetails } from '../../src/runtime/editor/details'
import { trackOwn, trackShown } from '../../src/runtime/shared/shown'
import { ref, nextTick, effectScope } from 'vue'
import { it, vi, expect, describe, afterEach, beforeEach } from 'vitest'

import type { DocumentRef, PageDetails, FieldDefinition } from '../../src/runtime/types'

vi.mock( '../../src/runtime/editor/pages', () => ({ findLocale: () => undefined, getSiteApp: () => ({ $router: { currentRoute: { value: { path: '/about' } } } }) }))

const about   = { id: 'about/about.yml', collection: 'about' }
const contact = { id: 'contact/contact.yml', collection: 'contact' }

const getDetails = ( reference: DocumentRef, isOwn = false ) => ({ isOwn, name: reference.collection, document: { $alchemy: reference } }) as unknown as PageDetails
const getNames   = ( item: PageDetails ) => {
  const { seo, others } = groupFields( item )
  return { seo: seo.map( field => field.field ), others: others.map( field => field.field ) }
}

const SEO = [ 'seo.title', 'seo.description' ]

let scope = effectScope()

beforeEach(() => {
  scope = effectScope()
  const fields = [ ...SEO, 'title', 'hours' ].map( field => ({ field, kind: 'text' }) as unknown as FieldDefinition )
  definitions.value = { about: fields, contact: fields }
  details.value     = [ getDetails( about ), getDetails( contact ) ]
  scope.run(() => trackShown(() => contact, () => [ 'hours' ]))
})

afterEach(() => scope.stop())

describe( 'the title and description for search engines', () => {
  it( 'are not offered while no page says that they are its own', () => {
    expect( details.value.map( item => getNames( item ).seo )).toEqual([ [], [] ])
  })
  it( 'are only those of the document a page names, for as long as it is open', async () => {
    const own = ref<DocumentRef>()
    scope.run(() => trackOwn(() => own.value ))
    own.value = about
    await nextTick()
    expect( details.value.map( item => getNames( item ).seo )).toEqual([ SEO, [] ])
    // They don't turn up among the other fields instead
    expect( getNames( details.value[1]! ).others ).toEqual([ 'title' ])
    scope.stop()
    expect( details.value.map( item => getNames( item ).seo )).toEqual([ [], [] ])
  })
  it( 'are those of the page found by its address', () => {
    details.value = [ getDetails( about, true ), getDetails( contact ) ]
    expect( details.value.map( item => getNames( item ).seo )).toEqual([ SEO, [] ])
  })
})

describe( 'a list that a page shows without EditableList', () => {
  const show = ( ...fields: string[]) => scope.run(() => trackShown(() => about, () => fields ))
  const list = ( min: number, max: number ) => {
    const fields      = [ 'title', 'text' ].map( field => ({ field, kind: 'text' }))
    definitions.value = { about: [{ min, max, fields, kind: 'list', field: 'steps' } as unknown as FieldDefinition ] }
    const item        = getDetails( about )
    Object.assign( item.document, { steps: [{ id: 'a' }, { id: 'b' }] })
    return item
  }
  it( 'is left out once all of it can be edited on the page', () => {
    const item = list( 2, 2 )
    expect( getNames( item ).others ).toEqual([ 'steps' ])
    show( 'steps.a.title', 'steps.a.text', 'steps.b.title' )
    expect( getNames( item ).others ).toEqual([ 'steps' ])
    show( 'steps.b.text' )
    expect( getNames( item ).others ).toEqual([])
  })
  it( 'stays while items can be added or removed, or some are missing', () => {
    show( 'steps.a.title', 'steps.a.text', 'steps.b.title', 'steps.b.text' )
    expect( getNames( list( 1, 2 )).others ).toEqual([ 'steps' ])
    expect( getNames( list( 3, 3 )).others ).toEqual([ 'steps' ])
  })
})

it( 'keeps the newest answer when an older one comes later', async () => {
  const answers: (( found: PageDetails[]) => void )[] = []
  vi.stubGlobal( '$fetch', () => new Promise( resolve => answers.push( resolve )))
  const requests = [ loadDetails(), loadDetails() ]
  answers[1]!([ getDetails( about ) ])
  answers[0]!([ getDetails( about ), getDetails( contact ) ])
  await Promise.all( requests )
  vi.unstubAllGlobals()
  expect( details.value.map( item => item.name )).toEqual([ 'about' ])
})
