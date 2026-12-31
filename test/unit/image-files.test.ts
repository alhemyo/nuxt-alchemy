import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { it, expect } from 'vitest'
import { findNamedImages } from '../../src/runtime/shared/image-files'
import { rm, mkdir, mkdtemp, writeFile } from 'node:fs/promises'

it( 'finds the uploads that files name', async () => {
  const folder = await mkdtemp( join( tmpdir(), 'alchemy-' ))
  const names  = [ 'a', 'b', 'c', 'd' ].map( letter => `${letter.repeat( 16 )}-10x10.webp` )
  await Promise.all([ 'app', 'content', 'node_modules' ].map( name => mkdir( join( folder, name ))))
  await writeFile( join( folder, 'app/page.vue' ), `<img src="/images/${names[0]}"><img src="/images/${names[0]}">` )
  await writeFile( join( folder, 'content/home.yml' ), `photo: /images/${names[1]}` )
  await writeFile( join( folder, 'node_modules/a.js' ), names[2]! )
  await writeFile( join( folder, 'app/notes.txt' ), names[3]! )
  await writeFile( join( folder, 'content/story.md' ), '[Menu](/files/0123456789abcdef/menu.pdf)' )
  expect( findNamedImages( folder ).sort()).toEqual([ '0123456789abcdef/menu.pdf', ...names.slice( 0, 2 ) ])
  expect( findNamedImages( folder, file => /\.(yml|md)$/.test( file ))).toEqual([ names[0] ])
  await rm( folder, { recursive: true })
})
