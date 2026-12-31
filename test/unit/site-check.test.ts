import { trackShown } from '../../src/runtime/shared/shown'
import { definitions } from '../../src/runtime/editor/state'
import { it, vi, expect, afterEach, beforeEach } from 'vitest'
import { getOpen, needsLook, siteCheck, needsSetup, loadSiteCheck } from '../../src/runtime/editor/site-check'
import { effectScope } from 'vue'

import type { Finding, FieldDefinition } from '../../src/runtime/types'

let scope = effectScope()

const right:    Finding = { mark: '✓', text: 'Fine' }
const missing:  Finding = { mark: '✗', text: 'Missing', canWait: true, needsSetup: true }
const refused:  Finding = { mark: '✗', text: 'Refused' }
const reminder: Finding = { mark: '!', text: 'Enter this address', canWait: true, isReminder: true }

const load = async ( ...findings: Finding[] ) => {
  vi.stubGlobal( '$fetch', vi.fn( async () => [ { findings, title: 'Your site' } ]))
  await loadSiteCheck()
}
const show = ( collection: string, ...fields: string[] ) => scope.run(() => trackShown(() => ({ id: `${collection}/a.yml`, collection }), () => fields ))

beforeEach( async () => {
  scope = effectScope()
  definitions.value = { home: [ { field: 'title', kind: 'text' }, { field: 'faq', kind: 'list', fields: [ { field: 'question', kind: 'text' } ] } ] as unknown as FieldDefinition[] }
  await load( right )
})

afterEach(() => {
  scope.stop()
  vi.unstubAllGlobals()
})

it( 'names fields that the open page shows and nobody can edit, for as long as it is open', () => {
  show( 'home', 'title', 'titel', 'body', 'faq.item-1.question', 'faq.item-1.answer' )
  show( 'home', 'titel' )
  show( 'shop', 'price' )
  expect( siteCheck.value[0]!.title ).toBe( 'This page' )
  expect( siteCheck.value[0]!.findings.map( item => item.text.split( ' can\'t' )[0] )).toEqual([ '"titel" of "home"', '"faq.item-1.answer" of "home"' ])
  expect( needsLook.value ).toBe( true )
  scope.stop()
  expect( siteCheck.value.map( group => group.title )).toEqual([ 'Your site' ])
  expect( needsLook.value ).toBe( false )
})

it( 'only calls for a look when something is wrong, not when it was never set up', async () => {
  await load( missing )
  expect([ needsLook.value, needsSetup.value ]).toEqual([ false, true ])
  await load( missing, refused )
  expect([ needsLook.value, needsSetup.value ]).toEqual([ true, true ])
})

it( 'keeps a reminder for when something else is open', () => {
  expect( getOpen({ title: '', findings: [ right, reminder ] })).toEqual([])
  expect( getOpen({ title: '', findings: [ missing, reminder ] })).toEqual([ missing, reminder ])
})
