import {
  clip, endPath, popGraphicsState, pushGraphicsState, rectangle, rotateDegrees, scale, translate,
  type PDFDocument, type PDFImage, type PDFPage,
} from 'pdf-lib'
import { ArtworkReview, inlineImage, prepareImage } from '@/lib/assets/artwork-bytes'
import type { ProofArtwork } from '@/lib/assets/proof-artwork'
import { sourceReference } from '@/lib/assets/design-source'
import { imageLimits } from '@/lib/assets/artwork-limits'
import { z } from 'zod'

const background = z.object({
  color: z.string().optional(),
  image: z.object({
    src: z.string(),
    fit: z.enum(['contain', 'cover']).optional(),
    opacity: z.number().finite().optional(),
    assetId: z.string().optional(),
    sourceUrl: z.string().optional(),
  }).strict().optional(),
}).strict().optional()
const backgrounds = z.object({ front: background, back: background }).strict().optional()

export function checkBackgrounds(input: unknown) {
  if (!backgrounds.safeParse(input).success) throw new ArtworkReview()
}

type Source = { src: string, fit?: 'cover' | 'contain', assetId?: string, sourceUrl?: string }
type Bounds = { x: number, y: number, width: number, height: number }
export function requirePlacement(box: Bounds, angle: number, opacity: number) {
  if (![box.x, box.y, box.width, box.height, angle, opacity].every(Number.isFinite) ||
      box.width <= 0 || box.height <= 0 || opacity <= 0 || opacity > 1) throw new ArtworkReview()
}

// One cache for one output PDF. A request cannot inherit another viewer's
// decoded artwork. Charge the decode budget once per unique source.
export function proofImages(pdf: PDFDocument, artwork?: ProofArtwork) {
  const images = new Map<string, PDFImage>()
  let pixels: number = imageLimits.proofPixels
  let bytes: number = imageLimits.proofBytes
  async function resolve(source: Source) {
    if (!source || typeof source.src !== 'string') throw new ArtworkReview()
    const ref = sourceReference(source)
    // Validate each occurrence even if another layer embedded these bytes.
    // An incomplete asset ID must never fall through to the inline cache.
    if (ref ? !artwork : (source.assetId !== undefined || source.src.startsWith('yls:') ||
        (source.sourceUrl !== undefined && source.sourceUrl !== source.src))) throw new ArtworkReview()
    const saved = images.get(source.src)
    if (saved) return saved
    const input = ref && artwork ? await artwork.original(ref) : inlineImage(source.src)
    bytes -= input.bytes.byteLength
    if (bytes < 0) throw new ArtworkReview()
    const image = await prepareImage(input, pixels)
    pixels -= image.width * image.height
    try {
      const embedded = await pdf.embedPng(image.png)
      if (embedded.width !== image.width || embedded.height !== image.height) throw new ArtworkReview()
      images.set(source.src, embedded)
      return embedded
    } catch {
      throw new ArtworkReview()
    }
  }

  return async (
    page: PDFPage, source: Source, box: Bounds, angle: number, opacity: number,
    fallback: 'contain' | 'cover',
  ) => {
    requirePlacement(box, angle, opacity)
    const fit = source.fit === undefined ? fallback : source.fit
    if (fit !== 'contain' && fit !== 'cover') throw new ArtworkReview()
    const image = await resolve(source)
    const { x, y, width, height } = box
    const ratio = (fit === 'cover' ? Math.max : Math.min)(width / image.width, height / image.height)
    // Rotate the whole frame and its clip about its center. In the frame's
    // unit square, a wide cover image extends past both left and right.
    const w = image.width * ratio / width
    const h = image.height * ratio / height
    if (![w, h].every(value => Number.isFinite(value) && value > 0)) throw new ArtworkReview()
    page.pushOperators(pushGraphicsState())
    if (angle) {
      page.pushOperators(translate(x + width / 2, y + height / 2), rotateDegrees(angle), translate(-width / 2, -height / 2))
    } else page.pushOperators(translate(x, y))
    page.pushOperators(rectangle(0, 0, width, height), clip(), endPath(), scale(width, height))
    page.drawImage(image, { x: (1 - w) / 2, y: (1 - h) / 2, width: w, height: h, opacity })
    page.pushOperators(popGraphicsState())
  }
}
export type DrawImage = ReturnType<typeof proofImages>
