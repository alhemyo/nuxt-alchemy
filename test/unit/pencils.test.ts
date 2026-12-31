import { ref, nextTick, effectScope } from 'vue'
import { it, vi, expect, describe, afterEach } from 'vitest'
import { pencils, usePencil } from '../../src/runtime/editor/pencils'

function createField( ...classes: string[] ) {
  const style = { setProperty: vi.fn(), removeProperty: vi.fn() }
  return { style, classList: { contains: ( name: string ) => classes.includes( name ) } } as unknown as HTMLElement
}

describe( 'the pencil of a field', () => {
  const scope = effectScope()

  afterEach(() => pencils.clear())

  it( 'is tied to the field by a name of its own', () => {
    const [ title, text ] = [ createField( 'alchemy-spot' ), createField( 'alchemy-spot' ) ]
    scope.run(() => [ title, text ].forEach( field => usePencil( ref( field ))))
    expect( pencils.size ).toBe( 2 )
    expect( pencils.get( title )).not.toBe( pencils.get( text ))
    expect( title.style.setProperty ).toHaveBeenCalledWith( 'anchor-name', pencils.get( title ))
  })

  it( 'goes away with the field', async () => {
    const element = ref<HTMLElement | null>( createField( 'alchemy-spot' ))
    scope.run(() => usePencil( element ))
    element.value = null
    await nextTick()
    expect( pencils.size ).toBe( 0 )
  })

  it( 'is left out where a button already says what it does', () => {
    scope.run(() => usePencil( ref( createField( 'alchemy-add' ))))
    expect( pencils.size ).toBe( 0 )
  })
})
