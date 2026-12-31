import { watch } from 'vue'

/** Waits until a reactive condition is true. */

export function until( condition: () => boolean ) {

  return new Promise<void>( resolve => {

    if ( condition())
      return resolve()

    const stop = watch( condition, isMet => {
      if ( !isMet )
        return
      stop()
      resolve()
    })

  })

}
