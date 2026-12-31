import { getGitHubApp } from '../../src/runtime/server/utils/github'
import { it, vi, expect } from 'vitest'

const settings = vi.hoisted(() => ({ github: undefined as object | undefined }))

vi.mock( '#imports', () => ({ useRuntimeConfig: () => ({ alchemy: settings }) }))

it.each([
  [ 'no settings', undefined ],
  [ 'empty settings', { appId: '', privateKey: '', repository: '' } ],
  [ 'no repository', { appId: '1', privateKey: 'key' } ],
  [ 'an address instead of a name', { appId: '1', privateKey: 'key', repository: 'https://github.com/acme/bakery' } ]
])( 'is off with %s', ( _, github ) => {
  settings.github = github
  expect( getGitHubApp()).toBeUndefined()
})

it( 'accepts an id read as a number, and a key on one line', () => {
  settings.github = { appId: 12345, privateKey: 'a\\nb', repository: 'acme/bakery' }
  expect( getGitHubApp()).toMatchObject({ appId: '12345', privateKey: 'a\nb' })
})
