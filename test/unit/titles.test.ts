import { hasTitle } from '../../src/titles'
import { it, expect } from 'vitest'

it.each([
  [ 'mk/home.yml', 'title: Дома', true ],
  [ 'mk/home.yml', 'hero:\n  title: Дома', false ],
  [ 'mk/home.yml', 'title:\nlead: Леб', false ],
  [ 'mk/home.yml', '', false ],
  [ 'mk/home.json', '{ "title": "Дома" }', true ],
  [ 'mk/home.json', '{ "lead": "Леб" }', false ],
  [ 'mk/about.md', '---\ntitle: За нас\n---\nЗдраво', true ],
  [ 'mk/about.md', '# За нас\n\nЗдраво', true ],
  [ 'mk/about.md', '---\nlead: Леб\n---\nЗдраво', false ],
  [ 'mk/about.md', 'Здраво', false ],
  [ 'mk/team.csv', 'name', true ]
])( 'finds the title of %s: %j', ( path, source, expected ) => {
  expect( hasTitle( path, source )).toBe( expected )
})
