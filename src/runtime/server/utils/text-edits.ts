import { createHash } from 'node:crypto'
import { TEXT_FIELD } from './published'
import { writeDocument } from './text-changes'
import { createConflict } from './lists'

import type { TextEdit } from '../../types'

/**
 * Turns what an editor wrote into Markdown, unless someone else was faster.
 *
 * @returns the new text. The same one when nothing changed.
 */

export function writeEdit( current: string, { field, content, version }: TextEdit ) {

  if ( getVersion( current ) !== version )
    throw createConflict()

  const text = writeDocument( content, current, field !== TEXT_FIELD )

  // Only a file ends with an empty line

  return current.trim() ? text : text.trimEnd()

}

/** @returns something that changes with the text */

export function getVersion( text: string ) {

  return createHash( 'sha256' ).update( text ).digest( 'hex' ).slice( 0, 16 )

}
