import { extname } from 'node:path'
import { splitPage } from './markdown'

/** A content file, split into the fields Alchemy can change and a text that only Markdown has. */

export interface ContentFile {
  text?:  string
  /** YAML source of the fields. */
  fields: string
  /** Puts the file together again. What didn't change stays exactly as it was. */
  write:  ( fields: string, text?: string ) => string
}

const START = '---\n'

/** @returns undefined for a type of file that can't be edited */

export function openFile( path: string, source: string ): ContentFile | undefined {

  const type = extname( path )

  if ( [ '.yml', '.yaml' ].includes( type ))
    return { fields: source, write: fields => fields }

  if ( type !== '.md' )
    return undefined

  // Written on Windows. The file gets its line ends back.

  const hasReturns       = source.includes( '\r\n' )
  const { matter, text } = splitPage( source.replaceAll( '\r\n', '\n' ))
  const start            = matter.indexOf( START ) + START.length
  const fields           = matter && matter.slice( start, matter.lastIndexOf( '---' ))

  // The first text of a page gets an empty line above it, like any other

  const isEmpty = Boolean( matter ) && !text.trim()

  const write = ( newFields: string, given = text ) => {
    const newText = isEmpty && given.trim() ? `\n${given.trim()}\n` : given
    const start  = writeMatter( matter, fields, newFields )

    // Without fields so far, the text has no empty line to keep

    const result = `${start}${matter || newText === text && start === matter ? newText : newText.replace( /^\n+/, '' )}`
    return hasReturns ? result.replaceAll( '\n', '\r\n' ) : result
  }

  return { text, write, fields }

}

function writeMatter( matter: string, before: string, after: string ) {

  if ( before === after )
    return matter

  const fields = after.endsWith( '\n' ) ? after : `${after}\n`

  if ( !matter )
    return `${START}${fields}---\n\n`

  const start = matter.indexOf( START ) + START.length

  return `${matter.slice( 0, start )}${fields}${matter.slice( start + before.length )}`

}
