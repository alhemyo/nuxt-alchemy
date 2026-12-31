/** Says why an upload didn't work. A host can refuse a large one before Alchemy sees it, and then says nothing useful. */

export function explainUpload( error: unknown, word: 'image' | 'file' ) {

  const { data, status } = error as { data?: { message?: string } | string, status?: number }

  if ( typeof data === 'object' && data?.message )
    return data.message

  return status === 413 ? `This ${word} is too large for this site. Use a smaller one.` : `Could not upload the ${word}. Try again.`

}
