'use client'

import { createContext, useContext } from 'react'
import { checkedImage } from '@/components/designer/checked-image'
import type { EditorLookup } from '@/lib/assets/editor-originals'

// Drawing a page can run independently of the DOM, authentication, and
// original-file transfers. Only the editor provider can supply private URLs.
export type Display = {
  resolve: typeof checkedImage
  original: EditorLookup
  failed?: () => void
  waiting?: (input: Parameters<EditorLookup>[0]) => string | undefined
}
export const initial: Display = { resolve: checkedImage, original: () => undefined }
export const ArtworkDisplay = createContext(initial)
export const useEditorArtwork = () => useContext(ArtworkDisplay)
