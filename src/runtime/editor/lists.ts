import { saveList } from './content'
import { reportSave } from './state'
import { ref, computed } from 'vue'
import { describeValue } from './values'
import { createStarters } from './inputs'
import { isGroup, getField } from '../shared/fields'

import type { FieldValue, DocumentRef, FieldDefinition } from '../types'

export interface ListProps {
  /** The items as they are now. */
  items:          unknown[]
  /** The items in the main language. Empty in that language itself. */
  originals?:     unknown[]
  reference:      DocumentRef
  definition:     FieldDefinition
  isTranslation?: boolean
}

/**
 * Everything an editor can do with a list, for the page and for the settings.
 *
 * @param getList Reads the list as it is now
 * @param save Receives the whole list after each change
 */

export function useList( getList: () => ListProps, save: ( items: unknown[] ) => void ) {

  const list    = computed( getList )
  const dragged = ref<number>()
  const isBusy  = ref( false )

  const isSimple  = computed(() => list.value.definition.fields?.[0]?.field === '' )
  const canRemove = computed(() => list.value.items.length > Number( list.value.definition.min ?? 0 ))
  const isFull    = computed(() => list.value.items.length >= Number( list.value.definition.max ?? Infinity ))

  // The main language decides which items there are. Here, only their fields can change.

  const isFixed = computed(() => Boolean( list.value.isTranslation ) && !isSimple.value )

  // Single values have no id to belong together by, so such a list is translated as a whole

  const originalText = computed(() => {
    const { items, originals = [], definition } = list.value
    return isSimple.value && !items.length && originals.length ? describeValue( definition, originals ) : undefined
  })

  /** Identifies an item: by its id, or by its position when it is a single value. */

  function getKey( index: number ) {

    const item = list.value.items[index]

    return isGroup( item ) ? String( item.id ?? index ) : String( index )

  }

  function getTitle( index: number ) {

    return describeItem( list.value.items[index], index )

  }

  /** Names an item after its first text, for buttons and rows. */

  function describeItem( item: unknown, index: number ) {

    const texts = ( list.value.definition.fields ?? []).flatMap( definition => {
      const text = definition.field ? getField( item, definition.field ) : item
      return typeof text === 'string' && text ? [ describeValue( definition, text ) ] : []
    })

    return texts[0] ?? `Item ${index + 1}`

  }

  function getReference( index: number ) {

    const item     = getKey( index )
    const previous = isSimple.value ? list.value.items[index] as FieldValue : undefined

    return { ...list.value.reference, item, field: list.value.definition.field, previous }

  }

  async function add( value: unknown ) {

    const saved = await saveList({ ...list.value.reference, field: list.value.definition.field, value, action: 'add' })

    save( saved.value )

  }

  /**
   * Adds an item right away, with something in every field it needs.
   *
   * @returns whether that was possible. If not, a form has to ask first.
   */

  async function addStarter() {

    const value = createStarters( list.value.definition.fields ?? [] )

    if ( !value || isBusy.value )
      return false

    isBusy.value = true

    try {

      await add( value )

      return true

    }
    catch {

      // The form says what is missing

      reportSave( 'idle' )

      return false

    }
    finally {

      isBusy.value = false

    }

  }

  /** Removes an item, and offers to bring it back. */

  function remove( index: number ) {

    return run( async () => {

      const { undo, value } = await saveList({ ...getReference( index ), action: 'remove' })

      save( value )

      if ( undo )
        reportSave( 'saved', 'Removed', { run: () => restore( undo ), label: 'Undo' })

    })

  }

  function restore( key: string ) {

    const { field } = list.value.definition

    return run( async () => save(( await saveList({ ...list.value.reference, field, item: key, action: 'restore' })).value ))

  }

  /** Moves an item to the position another one has now. */

  function move( index: number, to: number ) {

    // Moving down, the item goes behind the one that is there

    const next   = to > index ? to + 1 : to
    const before = next < list.value.items.length ? getKey( next ) : undefined

    return run( async () => save(( await saveList({ ...getReference( index ), action: 'move', before })).value ))

  }

  async function run( work: () => Promise<void> ) {

    if ( isBusy.value )
      return

    isBusy.value = true

    try {

      await work()

    }
    catch {

      // The status already shows the reason

    }
    finally {

      isBusy.value = false

    }

  }

  function startDrag( index: number, event: DragEvent ) {

    dragged.value = index

    // Firefox only drags something that carries data

    event.dataTransfer?.setData( 'text/plain', getTitle( index ))

  }

  async function drop( index: number ) {

    const from = dragged.value

    dragged.value = undefined

    if ( from !== undefined && from !== index )
      await move( from, index )

  }

  return {
    add,
    drop,
    move,
    remove,
    getKey,
    isBusy,
    isFull,
    isFixed,
    dragged,
    getTitle,
    isSimple,
    canRemove,
    startDrag,
    addStarter,
    originalText
  }

}
