import { defineBuildConfig } from 'unbuild'

/** The command is built next to the module. */

export default defineBuildConfig({
  entries: [ { input: 'src/cli/index', name: 'cli' } ]
})
