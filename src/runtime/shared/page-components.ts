import { h, defineAsyncComponent } from 'vue'

import Editable from '../components/Editable.vue'
import EditableList from '../components/EditableList.vue'
import EditableImage from '../components/EditableImage.vue'

import type { Ref, VNode, Component, FunctionalComponent } from 'vue'
import type { ListItem, ListPath, FieldPath, PathValue } from '../types'

// Only loaded on pages that show a whole Markdown text

const EditableContent = defineAsyncComponent(() => import( '../components/EditableContent.vue' ))

/** How Vue describes a component to the type checker of templates. */

type Rendered<Props, Slots = object> = VNode & { __ctx?: { props: Props, slots: Slots, attrs: Record<string, unknown>, emit: () => void } }

interface HtmlAttributes {
  class?: unknown
  style?: unknown
}

interface TextProps<D, F, L> extends HtmlAttributes {
  /** HTML tag to render. */
  as?:        string
  /** Only for an item from `EditableList`. Without it, the field belongs to the page. */
  doc?:       D | null
  /** Path of the field, such as `hero.title`. */
  field:      F
  /** Path of the field that says where the text leads. */
  linkField?: L
}

interface ImageProps<D, F, A> extends HtmlAttributes {
  doc?:      D | null
  field:     F
  /** Path of the field that describes the image for people who can't see it. */
  altField?: A
}

interface ListProps<F> extends HtmlAttributes {
  /** HTML tag around the list. */
  as?:        string
  field:      F
  /** HTML tag around each item. */
  itemAs?:    string
  /** Classes for each item. */
  itemClass?: unknown
}

/** The components of one page. */

export interface PageComponents<T extends object> {
  Editable:        <D extends object = T, F extends FieldPath<D> = FieldPath<D>, L extends FieldPath<D> = FieldPath<D>>( props: TextProps<D, F, L> ) => Rendered<TextProps<D, F, L>, { default?: ( props: { value: NonNullable<PathValue<D, F>> }) => unknown }>
  EditableList:    <F extends ListPath<T>>( props: ListProps<F> ) => Rendered<ListProps<F>, { default: ( props: { item: ListItem<T, F>, index: number }) => unknown }>
  EditableImage:   <D extends object = T, F extends FieldPath<D> = FieldPath<D>, A extends FieldPath<D> = FieldPath<D>>( props: ImageProps<D, F, A> ) => Rendered<ImageProps<D, F, A>>
  /** The text of a Markdown page. */
  EditableContent: ( props: HtmlAttributes ) => Rendered<HtmlAttributes>
}

/** Gives a page its own components, which fill in what they are about. */

export function bindComponents<T extends object>( page: Ref<T | undefined> ) {

  /** An item of a list says itself what it is. */

  const bind = ( component: Component ) => {

    const bound: FunctionalComponent = ( _, { attrs, slots }) => h( component, { doc: page.value, ...attrs }, slots )

    // Everything is passed on above. Otherwise, a class would be there twice.

    bound.inheritAttrs = false

    return bound

  }

  return {
    Editable:        bind( Editable as Component ),
    EditableList:    bind( EditableList as unknown as Component ),
    EditableImage:   bind( EditableImage as Component ),
    EditableContent: bind( EditableContent )
  } as unknown as PageComponents<T>

}
