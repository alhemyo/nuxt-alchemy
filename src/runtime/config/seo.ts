import type { JsonSchema } from '../types'

/** A picture for shared links. It is cut to the size they show. */

const SHARE_IMAGE: JsonSchema = { type: 'string', title: 'Picture', editor: 'image', isForSharing: true }

/** What every page has for search engines and shared links, without a line in the project's schema. */

export const SEO_FIELDS: JsonSchema = {
  type:                 'object',
  required:             [],
  properties:           {
    image:       SHARE_IMAGE,
    title:       { type: 'string', maxLength: 200 },
    description: { type: 'string', maxLength: 1000, editor: 'textarea' }
  },
  additionalProperties: false
}

/** A Markdown page has a title and a description already, so only the picture is missing. */

export function addShareImage( fields: Record<string, JsonSchema> ) {

  return { ...fields, seo: { type: 'object', required: [], ...fields.seo, properties: { image: SHARE_IMAGE, ...fields.seo?.properties } } }

}

/** Adds them to the fields of a page. What the project says about its own `seo` counts more. */

export function addSeo( fields: Record<string, JsonSchema> ) {

  const own = fields.seo?.properties ? fields.seo : undefined

  return { ...fields, seo: { ...SEO_FIELDS, ...own, properties: { ...SEO_FIELDS.properties, ...own?.properties } } }

}
