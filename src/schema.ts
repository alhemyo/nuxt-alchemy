import { addSeo, addShareImage } from './runtime/config/seo'
import { addTimeZone } from './runtime/config/time-zone'
import { followReference } from './runtime/server/utils/schema'

import type { JsonSchema } from './runtime/types'
import type { DefinedCollectionWithSchema } from './runtime/config/content'

interface TextRules {
  local?:    boolean
  format?:   string
  protocol?: RegExp
  hostname?: RegExp
}

interface ZodCheck {
  _zod: { def: TextRules & { check: string, value?: unknown } }
}

interface ZodSchema {
  _zod: { def: TextRules & { type: string, checks?: ZodCheck[] } }
}

interface ConverterOptions {
  target:         'draft-07'
  libraryOptions: {
    override:        ( context: { zodSchema: ZodSchema, jsonSchema: JsonSchema }) => void
    unrepresentable: 'any'
  }
}

interface SchemaWithConverter {
  '_zod'?:      unknown
  '~standard'?: { jsonSchema?: { input: ( options: ConverterOptions ) => JsonSchema } }
}

/**
 * Converts a collection's schema to the rules the server checks changes against.
 *
 * Nuxt Content converts Zod 4 schemas with the Zod version it brings along. When the project has a newer
 * one, limits such as `max( 60 )` silently disappear, so the project's own version does it here.
 *
 * @param warn Receives a message for rules that can't be checked
 */

export function getFieldRules( name: string, collection: DefinedCollectionWithSchema, warn: ( message: string ) => void ) {

  const schema    = collection.originalSchema as SchemaWithConverter | undefined
  const converter = schema?.['~standard']?.jsonSchema

  if ( converter ) {

    let hasCustomRule = false

    const rules = converter.input({
      target:         'draft-07',
      libraryOptions: {

        // Types without a JSON form stay without a type, which makes them not editable

        unrepresentable: 'any',
        override:        ({ zodSchema, jsonSchema }) => {

          const { type, checks = [] } = zodSchema._zod.def

          hasCustomRule ||= checks.some( check => check._zod.def.check === 'custom' )

          if ( type === 'date' )
            Object.assign( jsonSchema, describeDate( checks ))

          // Written as `z.url()` or `z.iso.datetime()`, or as a check of a text

          for ( const rules of [ zodSchema._zod.def, ...checks.map( check => check._zod.def ) ]) {

            if ( type === 'string' && rules.format === 'url' )
              Object.assign( jsonSchema, describeAddress( rules ))

            // Zod leaves out the format of a time that may lack its zone

            if ( type === 'string' && rules.format === 'datetime' && rules.local )
              Object.assign( jsonSchema, { format: 'date-time', isLocal: true })

          }

        }
      }
    })

    if ( hasCustomRule )
      warn( `Collection "${name}" uses refine() or another custom rule. Alchemy can't check those when someone edits.` )

    return rules

  }

  // Editing without the limits would be worse than not starting

  if ( schema && '_zod' in schema )
    throw new Error( `[alchemy] Collection "${name}" needs Zod 4.2 or newer.` )

  // Zod 3 and Valibot are converted correctly by Nuxt Content

  return collection.schema as unknown as JsonSchema

}

/** Every page has these, also when the project's schema doesn't mention them. */

const PAGE_FIELDS: Record<string, JsonSchema> = {
  title:       { type: 'string', minLength: 1, maxLength: 200 },
  description: { type: 'string', maxLength: 1000, editor: 'textarea' }
}

/** Lets editors change the title and description of a page, which Nuxt Content adds to every page itself. */

export function addPageFields( rules: JsonSchema, hasImage = false ) {

  const result = structuredClone( rules )
  const root   = followReference( result, result )

  if ( !root?.properties )
    return rules

  const { title, ...others } = root.properties

  // A title can't be removed. Without a description, search engines get the start of the text.

  if ( !title )
    root.required = [ 'title', ...root.required ?? [] ]

  root.properties = { title: title ?? PAGE_FIELDS.title!, ...others, description: others.description ?? PAGE_FIELDS.description! }

  if ( hasImage )
    root.properties = addShareImage( root.properties )

  return result

}

/** Gives a page made from data its title and description for search engines. */

export function addSeoFields( rules: JsonSchema ) {

  const result = structuredClone( rules )
  const root   = followReference( result, result )

  if ( !root )
    return rules

  root.properties = addSeo( root.properties ?? {})

  return result

}

/** Gives the settings of a site a place for its time zone. */

export function addTimeZoneField( rules: JsonSchema ) {

  const result = structuredClone( rules )
  const root   = followReference( result, result )

  if ( !root )
    return rules

  root.properties = addTimeZone( root.properties ?? {})

  return result

}

/** JSON Schema has no dates, so `z.date()` becomes a text such as `2027-03-01`, with its limits. */

function describeDate( checks: ZodCheck[] ): JsonSchema {

  return {
    type:    'string',
    format:  'date',
    minDate: getDateLimits( checks, 'greater_than' ).at( -1 ),
    maxDate: getDateLimits( checks, 'less_than' ).at( 0 )
  }

}

/** JSON Schema only knows that something is an address, not which kinds are allowed. */

function describeAddress({ protocol, hostname }: TextRules ): JsonSchema {

  return {
    ...protocol && { protocol: [ protocol.source, protocol.flags ] },
    ...hostname && { hostname: [ hostname.source, hostname.flags ] }
  }

}

/** Finds the limits of one kind, earliest first. */

function getDateLimits( checks: ZodCheck[], kind: string ) {

  return checks
    .map( check => check._zod.def )
    .filter( definition => definition.check === kind )
    .map( definition => definition.value )
    .filter( value => value instanceof Date )
    .map( value => value.toISOString().slice( 0, 10 ))
    .sort()

}
