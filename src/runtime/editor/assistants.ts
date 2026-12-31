import { ref } from 'vue'

/** An assistant that the editor connected. */

export interface Connection {
  id:     string
  /** What it calls itself. */
  name:   string
  /** Where it comes from, which it can't make up. */
  host:   string
  usedAt: number
  /** Whether it may make drafts, and not only read. */
  canChange: boolean
}

interface Assistants {
  /** The address of the site for assistants. */
  address:     string
  connections: Connection[]
}

const ADDRESS = '/api/_alchemy/connections'

/** Whether the site lets editors connect their assistants. */

export const hasAssistants = ref( false )

export const assistants    = ref<Assistants>()

export async function loadAssistants() {

  assistants.value = await $fetch<Assistants>( ADDRESS )

}

export async function endConnection( id: string ) {

  assistants.value = await $fetch<Assistants>( ADDRESS, { query: { id }, method: 'DELETE' })

}

/** Says on which day an assistant was last used. The site only knows it to the hour. */

export function describeUse( moment: number, now = Date.now()) {

  const [ day, today, yesterday ] = [ moment, now, now - 86_400_000 ].map( day => new Date( day ).toLocaleDateString( 'en-GB', { day: 'numeric', month: 'long' }))

  return `Last used ${day === today ? 'today' : day === yesterday ? 'yesterday' : `on ${day}`}`

}
