import { check } from './check'
import { setUp } from './setup'
import { ADDRESS } from './address'
import { spawn } from 'node:child_process'
import { Problem } from './problem'
import { createSite } from './create'
import { Writable } from 'node:stream'
import { parseArgs } from 'node:util'
import { createInterface } from 'node:readline'

const HELP = `Usage: nuxt-alchemy <command> [options]

Commands:
  new <folder>  Makes a small site to start from
  setup         Prepares your site: publishing to GitHub, signing in, and nuxt.config.ts
  check         Says what is still missing or wrong. Changes nothing

Run setup and check in the folder of your site.

Options for setup:
  --repository <owner/name>  Repository of the site, when it can't be found
  --branch <name>            Branch to publish to
  --new                      Create another app, also when .env already has one
  --help                     Show this text`

/**
 * Runs the command.
 *
 * @returns the exit code
 */

export async function run( values: string[] ) {

  let isHidden = false

  // The terminal shows what is typed through here, so a secret can be left out

  const output = new Writable({
    write: ( chunk, _, done ) => {
      if ( !isHidden )
        process.stdout.write( chunk )
      done()
    }
  })

  const terminal = createInterface({ input: process.stdin, output, prompt: '', terminal: process.stdin.isTTY && process.stdout.isTTY })
  const answers  = terminal[Symbol.asyncIterator]()

  // An open terminal takes Ctrl+C for itself

  terminal.on( 'SIGINT', () => process.exit( 130 ))

  try {

    const { values: options, positionals } = readArguments( values )

    if ( options.help || !positionals.length ) {

      console.log( HELP )

      return 0

    }

    if ( positionals[0] === 'new' && positionals.length < 3 ) {

      createSite({ say: text => console.log( text ), name: positionals[1], folder: process.cwd() })

      return 0

    }

    const command = positionals.join( ' ' )

    if ( command === 'check' )
      return await check({ say: text => console.log( text ), folder: process.cwd(), address: ADDRESS }) ? 0 : 1

    if ( command !== 'setup' )
      throw new Problem( `Unknown command "${command}". Use --help to see what is possible.` )

    await setUp({
      isNew:      options.new,
      branch:     options.branch,
      folder:     process.cwd(),
      repository: options.repository,
      address:    ADDRESS,

      say: text => console.log( text ),
      ask: async ( question, isSecret = false ) => {

        process.stdout.write( question )

        isHidden = isSecret

        const { value, done } = await answers.next()

        // The line break was hidden too

        if ( isSecret )
          process.stdout.write( '\n' )

        isHidden = false

        // Nobody is there to answer any more, and some questions are asked again until they are

        if ( done )
          throw new Problem( 'The command was stopped. Run it again to continue.' )

        return String( value ).trim()

      },
      open: url => {
        console.log( `Opening your browser. If nothing happens, open ${url}` )
        openBrowser( url )
      }
    })

    return 0

  }
  catch ( error ) {

    if ( !( error instanceof Problem ))
      throw error

    console.error( `\n✗ ${error.message}` )

    return 1

  }
  finally {

    terminal.close()

  }

}

function readArguments( args: string[] ) {

  try {

    return parseArgs({
      args,
      allowPositionals: true,
      options:          {
        new:        { type: 'boolean' },
        help:       { type: 'boolean' },
        branch:     { type: 'string' },
        repository: { type: 'string' }
      }
    })

  }
  catch ( error ) {

    throw new Problem(( error as Error ).message )

  }

}

/** Without a browser, the address in the terminal is enough. */

function openBrowser( url: string ) {

  const [ command, ...values ] = {
    win32:  [ 'cmd', '/c', 'start', '', url ],
    darwin: [ 'open', url ]
  }[process.platform as string] ?? [ 'xdg-open', url ]

  spawn( command!, values, { stdio: 'ignore', detached: true }).on( 'error', () => {}).unref()

}
