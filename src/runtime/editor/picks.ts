import type { Draft, DocumentRef } from '../types'

/** Whether an editor wants to publish something, and how new it was when they said so. */

export interface Pick {
  isPicked:  boolean
  updatedAt: number
}

export type Picks = Record<string, Pick>

export interface DraftSection {
  name:     string
  isOwn:    boolean
  drafts:   Draft[]
  picture?: string
  /** Whether these are of the editor's assistant. */
  isAssistant: boolean
}

const KEY = 'alchemy-picks'

/** Identifies a draft in lists. */

export function getDraftKey({ id, field, collection }: DocumentRef & { field: string }) {

  return `${collection}/${id}/${field}`

}

/** Puts an editor's own drafts first, then those of their assistant, then those of each other editor. */

export function groupByEditor( drafts: Draft[] ) {

  const sections: DraftSection[] = []

  for ( const draft of drafts ) {

    const { editorName: name, editorPicture: picture } = draft

    const isOwn       = Boolean( draft.isOwn )
    const isAssistant = Boolean( draft.assistantName )

    const section = sections.find( item => item.isOwn === isOwn && item.isAssistant === isAssistant && ( isOwn || ( item.name === name && item.picture === picture )))

    if ( section )
      section.drafts.push( draft )
    else
      sections.push({ name, isOwn, picture, isAssistant, drafts: [ draft ] })

  }

  const getPlace = ({ isOwn, isAssistant }: DraftSection ) => isOwn ? Number( isAssistant ) : 2

  return sections.sort(( a, b ) => getPlace( a ) - getPlace( b ))

}

/** Says whose drafts these are. */

export function describeOwner({ name, isOwn, isAssistant }: Omit<DraftSection, 'drafts'> ) {

  if ( isAssistant )
    return isOwn ? 'Your assistant' : `${name}'s assistant`

  return isOwn ? 'Yours' : name

}

// ---- [ NEW PAGES ]

/** Finds the draft that adds the page a draft was written on, when that page is new. */

function findNewPage({ newPage }: Draft, drafts: Draft[] ) {

  return newPage && drafts.find( item => item.field === '$page' && item.id === newPage.id && item.collection === newPage.collection )

}

/**
 * Lists what can only be published together with a draft: a new page with everything written on it. Without
 * that, it would go on the site with the examples it started with. Its translations may follow later.
 */

function findTogether( draft: Draft, drafts: Draft[] ) {

  const page = draft.field === '$page' ? draft : findNewPage( draft, drafts )

  if ( !page || page.id !== draft.id || page.collection !== draft.collection )
    return [ draft ]

  return [ page, ...drafts.filter( item => item !== page && item.id === page.id && item.collection === page.collection ) ]

}

// ---- [ PICKING ]

/** Someone's own drafts are picked until they say otherwise, and those of others only when they say so. */

function isWanted( draft: Draft, drafts: Draft[], picks: Picks ) {

  const together = findTogether( draft, drafts )
  const pick     = picks[getDraftKey( together[0]! )]

  // What was picked may have changed since, so the editor has to look at it again

  const isCurrent = pick && ( !pick.isPicked || pick.updatedAt === getNewest( together ))

  return isCurrent ? pick.isPicked : Boolean( together[0]!.isOwn )

}

function getNewest( drafts: Draft[] ) {

  return Math.max( ...drafts.map( draft => draft.updatedAt ))

}

/** Lists the drafts that will be published. */

export function findPicked( drafts: Draft[], picks: Picks ) {

  return drafts.filter( draft => {

    const page = findNewPage( draft, drafts )

    return isWanted( draft, drafts, picks ) && ( !page || isWanted( page, drafts, picks ))

  })

}

/** Picks some drafts or leaves them out, along with what they can't be published without. */

export function pickDrafts( chosen: Draft[], isPicked: boolean, drafts: Draft[], picks: Picks ) {

  const pages = isPicked ? chosen.flatMap( draft => findNewPage( draft, drafts ) ?? [] ) : []

  const added = [ ...chosen, ...pages ].map( draft => {

    const together = findTogether( draft, drafts )

    return [ getDraftKey( together[0]! ), { isPicked, updatedAt: getNewest( together ) }] as const

  })

  return { ...picks, ...Object.fromEntries( added ) }

}

/** Forgets what was said about drafts that are gone, as a later one is something else. */

export function forgetPicks( drafts: Draft[], picks: Picks ): Picks {

  const keys = new Set( drafts.map( getDraftKey ))

  return Object.fromEntries( Object.entries( picks ).filter(([ key ]) => keys.has( key )))

}

// ---- [ REMEMBERING ]

/** Something left out on purpose must not be back in after the page is loaded again. */

export function readPicks(): Picks {

  try {

    return JSON.parse( localStorage.getItem( KEY ) ?? '{}' ) as Picks

  }
  catch {

    return {}

  }

}

export function storePicks( picks: Picks ) {

  try {

    localStorage.setItem( KEY, JSON.stringify( picks ))

  }
  catch {

    // Some browsers keep nothing in private windows

  }

}
