import { getStore } from './store'
import { randomUUID } from 'node:crypto'
import { getSettings } from './settings'
import { join, dirname, resolve as resolvePath } from 'node:path'
import { mkdirSync, renameSync, readFileSync, writeFileSync } from 'node:fs'

type Entries<T> = [ string, T ][]

/**
 * Remembers the last few things for a short time, each with a key that can't be guessed.
 *
 * Some stores let the browser remember it instead, for servers that share no memory between requests.
 *
 * @param findFile Where to keep them, so they are still there after a restart. Without it, they stay in memory.
 */

export function createMemory<T>( max: number, findFile?: () => string ) {

  let entries: Entries<T> = []

  // Read again each time, as another process may have written it

  function read() {

    return findFile ? readEntries<T>( findFile()) : entries

  }

  function write( next: Entries<T> ) {

    if ( findFile )
      writeEntries( findFile(), next )
    else
      entries = next

  }

  const findKeeper = () => findFile ? undefined : getStore().memory

  return {

    /** @returns the key to find it with */

    add( value: T ) {

      const keeper = findKeeper()

      if ( keeper )
        return keeper.write( value )

      const key = randomUUID()

      write([ ...read(), [ key, value ] as [ string, T ] ].slice( -max ))

      return key

    },

    find( key: string ) {

      const keeper = findKeeper()

      return keeper ? keeper.read( key ) as T | undefined : read().find( entry => entry[0] === key )?.[1]

    },

    /** Finds something for the last time. */

    take( key: string ) {

      const keeper = findKeeper()

      // What it is about has to be checked anyway, so using a key twice does no harm

      if ( keeper )
        return keeper.read( key ) as T | undefined

      const all   = read()
      const found = all.find( entry => entry[0] === key )

      if ( found )
        write( all.filter( entry => entry !== found ))

      return found?.[1]

    }

  }

}

/** On a developer's computer, the server starts again after each change of a content file. */

export function getMemoryFile( name: string ) {

  return join( dirname( resolvePath( getSettings().database )), `alchemy-${name}.json` )

}

function readEntries<T>( file: string ): Entries<T> {

  try {

    return JSON.parse( readFileSync( file, 'utf8' )) as Entries<T>

  }
  catch {

    // Nothing was remembered yet

    return []

  }

}

function writeEntries<T>( file: string, entries: Entries<T> ) {

  mkdirSync( dirname( file ), { recursive: true })

  // In one step, so a restart can't leave half a file

  writeFileSync( `${file}.new`, JSON.stringify( entries ), { mode: 0o600 })
  renameSync( `${file}.new`, file )

}
