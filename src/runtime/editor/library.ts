import { editor } from './state'
import { loadDrafts } from './drafts'
import { ref, computed, shallowRef } from 'vue'
import { keepUpload, deleteUpload } from './uploads'

import type { GalleryImage } from '../types'

export type Progress = 'uploading' | 'deleting' | 'saving'

interface LibraryOptions {
  /** The one that is used now. It can't be deleted, also before a form around it is saved. */
  path?:   string
  /** Puts the focus back into the window, as the button that was clicked may go away. */
  focus:   () => void
  /** Sends a file to the server, and returns its path. */
  upload:  ( file: File ) => Promise<string>
}

/** What the windows for pictures and for files have in common: uploading, choosing and deleting. */

export function useLibrary({ path: used, focus, upload: sendFile }: LibraryOptions ) {

  const items    = shallowRef<GalleryImage[]>()
  const picked   = ref( used ?? '' )
  const search   = ref( '' )
  const problem  = ref( '' )
  const progress = ref<Progress>()
  const isAsking = ref( false )

  /** Something published that was just deleted, and everything as it was before. */

  const removed = shallowRef<{ path: string, items: GalleryImage[] }>()

  const current   = computed(() => items.value?.find( item => item.path === picked.value ))
  const canDelete = computed(() => picked.value !== used && Boolean( current.value?.canDelete ))

  /** @returns undefined when it didn't work. The reason is shown. */

  async function send<T>( kind: Progress, store: () => Promise<T> ) {

    if ( progress.value )
      return

    focus()

    progress.value = kind
    problem.value  = ''

    try {

      return await store()

    }
    catch ( error ) {

      problem.value = ( error as Error ).message

    }
    finally {

      progress.value = undefined

    }

  }

  async function upload( file: File | undefined ) {

    const path = file && await send( 'uploading', () => sendFile( file ))

    if ( !path )
      return

    const others = items.value ?? []

    items.value  = [ others.find( item => item.path === path ) ?? { path, isDraft: true, canDelete: true }, ...others.filter( item => item.path !== path ) ]
    search.value = ''
    picked.value = path

  }

  async function remove() {

    const path = picked.value

    // A published one stays until the next publication, so it can be undone. Any other is gone right away.

    const isFinal = !editor.value || Boolean( current.value?.isDraft )

    if ( isFinal && !isAsking.value ) {

      isAsking.value = true
      return

    }

    isAsking.value = false

    const isDone = await send( 'deleting', async () => {
      await deleteUpload( path )
      return true
    })

    if ( !isDone )
      return

    removed.value = isFinal ? undefined : { path, items: items.value ?? [] }
    items.value   = items.value?.filter( item => item.path !== path )
    picked.value  = ''

    // There is something to publish now

    if ( !isFinal )
      await loadDrafts().catch(() => undefined )

  }

  async function restore() {

    const { path, items: before } = removed.value!

    const isDone = await send( 'deleting', async () => {
      await keepUpload( path )
      return true
    })

    if ( !isDone )
      return

    // Others may have been uploaded since

    const added = items.value?.filter( item => !before.includes( item )) ?? []

    items.value   = [ ...added, ...before ]
    picked.value  = path
    removed.value = undefined

    await loadDrafts().catch(() => undefined )

  }

  return { send, items, picked, remove, search, upload, current, problem, removed, restore, isAsking, progress, canDelete }

}
