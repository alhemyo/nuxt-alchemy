import { getDrafts, getPictures } from '../utils/drafts'
import { IMAGES } from '../utils/image-state'
import { isMove, PAGE_FIELD, getPageState, getPageLanguages } from '../utils/page-state'
import { getPath } from '../utils/collections'
import { findLinkingPages } from '../utils/linking-pages'
import { describeDraft, describeImageDraft, describePageDraft } from '../utils/draft-texts'
import { requireEditor } from '../utils/session'
import { defineEventHandler } from 'h3'

/** Lists all drafts for the editor's bar. */

export default defineEventHandler( async event => {

  const { email } = requireEditor( event )

  const drafts   = getDrafts()
  const pictures = getPictures()

  // Publishing another address changes the links to it too

  const moves = drafts.filter( draft => draft.field === PAGE_FIELD ).flatMap( draft => isMove( draft.value ) ? [{ draft, change: { to: draft.value.to, path: getPath( draft ) } }] : [] )
  const links = new Map( await Promise.all( moves.map( async ({ draft, change }) => [ draft.id, await findLinkingPages( event, [ change ]) ] as const )))

  // What was written on a page that is deleted now comes back with it

  return drafts
    .filter( draft => draft.field === PAGE_FIELD || draft.collection === IMAGES || !getPageState( draft, true ).isDeleted )
    .map(({ kept, assistant, editorEmail, ...draft }) => {

      const isPage    = draft.field === PAGE_FIELD
      const isImage   = draft.collection === IMAGES
      const isNew     = !isPage && !isImage && getPageState( draft, true ).isDraft
      const described = isPage ? describePageDraft( draft, drafts, links.get( draft.id )) : isImage ? describeImageDraft( draft ) : describeDraft( draft )

      return {
        ...described,
        isOwn:         editorEmail === email,
        replaced:      kept && { name: kept.editorName, isOwn: kept.editorEmail === email },
        assistantName: assistant,
        newPage:       isNew ? getPageLanguages( draft )[0] : undefined,
        editorPicture: pictures.get( editorEmail )
      }

    })

})
