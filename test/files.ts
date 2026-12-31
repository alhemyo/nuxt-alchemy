/** Creates something that looks like an Office file from outside: a ZIP archive with these names in it. */

export function createOffice( ...names: string[] ) {
  return Buffer.from( `PK\x03\x04[Content_Types].xml${names.join( '' )}`, 'latin1' )
}
