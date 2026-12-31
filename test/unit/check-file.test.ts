import { checkFile } from '../../src/runtime/server/utils/check-file'
import { createOffice } from '../files'
import { getFileName } from '../../src/runtime/shared/files'
import { it, expect, describe } from 'vitest'

const PDF = Buffer.from( '%PDF-1.7\nhello' )

function getProblem( data: Buffer ) {
  try {
    checkFile( data, 'file.pdf' )
  }
  catch ( error ) {
    return ( error as Error ).message
  }
}

describe( 'a file to download', () => {
  it( 'gets a clean name, and the same one every time', () => {
    const { name } = checkFile( PDF, 'Ценовник 2027 (final).PDF' )
    expect( name ).toMatch( /^[0-9a-f]{16}\/cenovnik-2027-final\.pdf$/ )
    expect( checkFile( PDF, 'Ценовник 2027 (final).PDF' ).name ).toBe( name )
    expect( getFileName( `/files/${name}` )).toBe( 'cenovnik-2027-final.pdf' )
    for ( const odd of [ '', '价目表.pdf', '../../.env', '<script>.html' ])
      expect( checkFile( PDF, odd ).name, odd ).toMatch( /^[0-9a-f]{16}\/[a-z]+\.pdf$/ )
  })
  it( 'is known by its content, whatever its name says', () => {
    for ( const [ folder, type ] of [[ 'word', 'docx' ], [ 'xl', 'xlsx' ], [ 'ppt', 'pptx' ]] as const )
      expect( checkFile( createOffice( `${folder}/document.xml` ), 'list.pdf' ).name ).toMatch( new RegExp( `/list\\.${type}$` ))
  })
  it( 'has to be of a kind that is safe to offer', () => {
    for ( const text of [ '<html><script>alert(1)</script>', '<svg xmlns="http://www.w3.org/2000/svg"/>', 'MZ', 'PK\x03\x04 other.txt', ' %PDF-1.7' ])
      expect( getProblem( Buffer.from( text, 'latin1' )), text ).toBe( 'Use a PDF, DOCX, XLSX or PPTX file.' )
    expect( getProblem( createOffice( 'word/document.xml', 'word/vbaProject.bin' ))).toContain( 'macros' )
    expect( getProblem( Buffer.from( 'd0cf11e0a1b11ae100', 'hex' ))).toContain( 'password' )
  })
})
