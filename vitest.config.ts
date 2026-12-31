import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  test: {
    include:     [ 'test/**/*.test.ts' ],
    testTimeout: 20_000,
    hookTimeout: 90_000
  },
  resolve: {
    alias: {
      '#alchemy/images':      fileURLToPath( new URL( './test/unit/images.fixture.ts', import.meta.url )),
      '#alchemy/pages':       fileURLToPath( new URL( './test/unit/pages.fixture.ts', import.meta.url )),
      '#imports':             fileURLToPath( new URL( './test/unit/imports.fixture.ts', import.meta.url )),
      '#alchemy/placeholders': fileURLToPath( new URL( './test/unit/placeholders.fixture.ts', import.meta.url )),
      '#alchemy/collections': fileURLToPath( new URL( './test/unit/collections.fixture.ts', import.meta.url ))
    }
  }
})
