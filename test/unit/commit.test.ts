import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { findCommits } from '../../src/commit'
import { it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { rmSync, mkdtempSync } from 'node:fs'

it( 'names the commit of a build and those before it, or nothing without one', async () => {
  const folder = mkdtempSync( join( tmpdir(), 'alchemy-' ))
  const git    = ( ...options: string[] ) => execFileSync( 'git', options, { cwd: folder, stdio: 'pipe' }).toString().trim()
  expect( await findCommits( folder )).toEqual([])
  git( 'init' )
  expect( await findCommits( folder )).toEqual([])
  const commit = ( message: string ) => { git( '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '--allow-empty', '-m', message ); return git( 'rev-parse', 'HEAD' ) }
  const [ first, second ] = [ commit( 'First' ), commit( 'Second' ) ]
  expect( await findCommits( folder )).toEqual([ second, first ])
  rmSync( folder, { recursive: true })
})
