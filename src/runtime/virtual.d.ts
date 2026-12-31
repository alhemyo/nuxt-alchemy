declare module '#alchemy/collections' {

  import type { EditableCollection } from './types'

  export const collections: EditableCollection[]

}

declare module '#alchemy/placeholders' {

  /** Patterns for what is still to be filled in. */

  export const placeholders: { flags: string, source: string }[]

}

declare module '#alchemy/pages' {

  /** Addresses of the pages with content, by the name in `useAlchemyPage`. */

  export const pageRoutes: Record<string, { path: string, locale?: string }[]>

}

declare module '#alchemy/images' {

  export const images: {
    /** Address of uploaded images, such as `/images`. */
    path:         string
    /** Images of the project, by address. Only known in a production build. */
    files:        string[]
    /** Uploads that files name which only developers change, such as the code of a page. Those are never deleted. */
    fixed:        string[]
    /** Where uploads belong, seen from the project: `public/images`. */
    folder:       string
    /** The project's public folder on this computer. Only known in development. */
    publicFolder: string
    /** The folder of the whole project. Empty in production. */
    project:      string
  }

  export const downloads: {
    /** Address of uploaded files, such as `/files`. */
    path:   string
    /** Files of the project, by address. Only known in a production build. */
    files:  string[]
    /** Where uploads belong, seen from the project: `public/files`. */
    folder: string
  }

}

declare module '#alchemy/nuxt-content' {

  export * from '@nuxt/content'

}

declare module '#alchemy/renderer' {

  import type { DefineComponent } from 'vue'

  /** The one of Nuxt Content. */

  const ContentRenderer: DefineComponent<{ value: object, components?: Record<string, unknown> }>

  export default ContentRenderer

}
