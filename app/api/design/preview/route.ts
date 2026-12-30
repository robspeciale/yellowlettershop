import { TextReview } from '@/components/designer/text-review'
import { ArtworkReview } from '@/lib/assets/artwork-bytes'
import { NextRequest, NextResponse } from 'next/server'
import { PROOF_BUCKET } from '@/lib/orders/proof-storage'
import { readTemporaryPreview } from '@/lib/orders/temporary-preview'
import { designSender } from '@/lib/orders/checkout-review'
import { addReturnAddress } from '@/lib/orders/render-proof'
import { postcardColor } from '@/lib/orders/postcard-print'
import { previewOptions } from '@/lib/orders/preview-retention'
import { z } from 'zod'
import { privateOrderRequest } from '@/lib/orders/private-request'
import { sampleReference } from '@/lib/orders/sample-reference'
import { resolveSample } from '@/lib/orders/sample-recipient'
import { currentSample, sampleMetadata } from '@/lib/orders/sample-proof'
import { createClient } from '@/utils/supabase/service'
import { preparePublication } from '@/lib/assets/preview-publication'
import { proofArtwork } from '@/lib/assets/artwork-access'
import { renderDesignPreview } from '@/app/api/design/preview/_render/pdf-renderer'
import { buildTokenContext, type SenderInput } from '@/components/designer/tokens/recipient-map'
import type { RecipientDTO } from '@/components/designer/preview/recipient-dto'
import { InvalidArtwork, isMailFormatId } from '@/components/designer/mail-spec'
import { normalizeProofDocument } from '@/components/designer/design-document'

const recipientChanged = () => NextResponse.json(
  { error: 'Reopen this preview and check the current recipient.' },
  { status: 409, headers: { 'Cache-Control': 'private, no-store' } },
)

const PreviewRequestSchema = z.object({
  designState: z.unknown(),
  formatId: z.string().refine(isMailFormatId).optional(),
  orientation: z.enum(['portrait', 'landscape']).optional(),
  recipient: sampleReference.optional(),
  sender: z.record(z.string()).optional(),
  draft: z.object({
    draftId: z.string().uuid(), revision: z.string().datetime({ offset: true }), senderId: z.string().uuid(),
  }).strict().optional(),
  // legacy checkout shape
  contactCard: z.any().optional(),
  sampleData: z.record(z.unknown()).optional(),
  addCropMarks: z.boolean().optional(),
}).refine(input => !(input.draft || input.recipient) ||
  (!input.sender && input.contactCard === undefined && !input.sampleData))
  .refine(({ draft, recipient }) => !draft || !recipient ||
    (recipient.kind === 'order' && recipient.draftId === draft.draftId && recipient.revision === draft.revision))

const senderChanged = () => NextResponse.json(
  { error: 'Check the saved sender and reopen this design from the current order.' },
  { status: 409, headers: { 'Cache-Control': 'private, no-store' } },
)

function emptyRecipient(): RecipientDTO {
  return { id: '', firstName: '', lastName: '', addressLine1: '', addressLine2: '', city: '', state: '', zipCode: '', company: '', email: '', phone: '' }
}

export const GET = readTemporaryPreview('designer')

export const POST = privateOrderRequest(async (req: NextRequest, { userId }) => {
  try {
    const data = PreviewRequestSchema.parse(await req.json().catch(() => null))
    const doc = normalizeProofDocument(data.designState, data)
    const { formatId, orientation } = doc

    const supabase = createClient()
    const source = data.draft
    const selected = data.recipient
    const sample = selected ? await resolveSample({ db: supabase, req, owner: userId }, selected) : undefined
    if (selected && (!sample || (sample.senderRequired && !source))) return recipientChanged()
    const recipient = sample?.details ?? emptyRecipient()
    const verified = source && await designSender(supabase, userId, source.draftId)
    if (source && (!verified || verified.revision !== source.revision ||
        verified.sender.contactCardId !== source.senderId)) return senderChanged()
    const sender: SenderInput = verified?.sender.contactCardData ?? data.sender ?? {}
    const artwork = verified ? addReturnAddress(doc, verified.sender, postcardColor(doc) === '4/1') : doc
    if (!artwork) return senderChanged()
    const ctx = buildTokenContext(recipient, sender)

    const files = proofArtwork(req, userId)
    const { bytes, pageCount, widthIn, heightIn } = await renderDesignPreview(artwork, ctx, formatId, orientation, {
      addCropMarks: data.addCropMarks !== false, artwork: files, personalizedSample: !!selected,
    })

    const previewId = crypto.randomUUID()
    const path = `${userId}/${previewId}.pdf`
    const binding = verified?.binding(bytes)
    const file = { owner: userId, id: previewId, bytes, sender: binding }
    const evidence = selected && sampleMetadata(file, selected)
    if (evidence && !await currentSample(req, supabase, file, evidence)) return recipientChanged()
    const issued = Date.now()
    const publication = await preparePublication(files, {
      kind: 'designer', owner: userId, id: previewId, pdf: bytes,
      sender: source && binding ? { id: source.draftId, binding } : undefined,
    }, issued)
    const options = { ...previewOptions, metadata: {
      ...previewOptions.metadata,
      ...(evidence ? { yls_sample: evidence } : {}),
      ...(source && binding ? { yls_draft: source.draftId, yls_binding: binding } : {}),
      ...(publication.marker ? { yls_publication: publication.marker } : {}),
    } }
    const { error: uploadError } = await supabase.storage
      .from(PROOF_BUCKET)
      .upload(path, Buffer.from(bytes), options)
    if (uploadError) throw Error('Preview storage unavailable')
    if (source && (await designSender(supabase, userId, source.draftId))?.binding(bytes) !== binding) {
      return senderChanged()
    }

    if (evidence && !await currentSample(req, supabase, file, evidence)) return recipientChanged()
    await publication.confirm()
    if (evidence) {
      if (!await currentSample(req, supabase, file, evidence)) return recipientChanged()
      if (source && (await designSender(supabase, userId, source.draftId))?.binding(bytes) !== binding) {
        return senderChanged()
      }
    }
    return NextResponse.json({
      previewId,
      pdfUrl: '/api/design/preview?id=' + previewId,
      pageCount,
      widthIn,
      heightIn,
      dpi: 300,
      colorSpace: 'rgb',
      generatedAt: new Date(issued).toISOString(),
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof ArtworkReview || error instanceof TextReview) {
      return NextResponse.json({ error: error.message }, {
        status: 400, headers: { 'Cache-Control': 'private, no-store' },
      })
    }
    const invalid = error instanceof z.ZodError || error instanceof InvalidArtwork
    return NextResponse.json(
      { error: invalid ? 'Check the artwork, size and orientation.' : 'Preview generation failed' },
      { status: invalid ? 400 : 500, headers: { 'Cache-Control': 'private, no-store' } },
    )
  }
})
