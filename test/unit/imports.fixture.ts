/** Stands in for what Nuxt provides. Tests replace it with their own settings. */

export function useRuntimeConfig(): unknown {
  throw new Error( 'This test needs its own settings.' )
}
