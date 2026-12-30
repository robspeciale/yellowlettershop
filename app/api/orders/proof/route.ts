import { preparePublication } from '@/lib/assets/preview-publication'
import { proofArtwork } from '@/lib/assets/artwork-access'
import { TextReview } from '@/components/designer/text-review'
import { ArtworkReview } from '@/lib/assets/artwork-bytes'
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { PDFDocument } from 'pdf-lib'
import { activeDraft, registerSample, reviewAgain, sameInputs } from '@/lib/orders/checkout-review'
import { privateOrderRequest } from '@/lib/orders/private-request'
import { draftIdle } from '@/lib/orders/draft-access'
import { createClient } from '@/utils/supabase/service'
import { loadTrustedCheckout } from '@/lib/orders/trusted-checkout'
import { loadPricingConfig } from '@/lib/orders/pricing-config'
import { renderOrderStatePdf } from '@/lib/orders/render-proof'
import { PROOF_BUCKET } from '@/lib/orders/proof-storage'
import { readTemporaryPreview } from '@/lib/orders/temporary-preview'
import { previewOptions } from '@/lib/orders/preview-retention'

const ProofRequestSchema = z.object({
  orderState: z.record(z.unknown()),
})

export const GET = readTemporaryPreview('checkout')

/**
 * Pre-submit proof for the order wizard's Review step: the customer's design
 * rendered print-accurate (same pdf-lib engine as the designer preview) with
 * the first recipient's data merged in.
 */
export const POST = privateOrderRequest(async (req: NextRequest, { userId }) => {
  try {
    const body = await req.json().catch(() => null)
    const { orderState } = ProofRequestSchema.parse(body)

    const supabase = createClient()
    const draft = await activeDraft(supabase, userId, orderState.orderId)
    if (!draft || !sameInputs(draft, orderState)) return NextResponse.json({ error: reviewAgain }, { status: 409 })
    const busy = () => NextResponse.json({ error: 'Check the original checkout before replacing its proof.' }, { status: 409 })
    if (!await draftIdle(supabase, userId, draft.id)) return busy()
    const quote = await loadTrustedCheckout(supabase, userId, draft.order_state, await loadPricingConfig(supabase), false)
    if (!quote.ok) return NextResponse.json({ error: quote.error }, { status: quote.status })
    const files = proofArtwork(req, userId)
    const { bytes, formatId } = await renderOrderStatePdf(quote.snapshot, files)

    const pageCount = (await PDFDocument.load(bytes)).getPageCount()
    const proofId = crypto.randomUUID()
    // Start the UI deadline before storage creates the file, never after upload latency.
    const issued = Date.now()
    const generatedAt = new Date(issued).toISOString()
    const publication = await preparePublication(files, {
      kind: 'checkout', owner: userId, id: proofId, pdf: bytes,
    }, issued)
    const options = publication.marker ? { ...previewOptions, metadata: {
      ...previewOptions.metadata, yls_publication: publication.marker,
    } } : previewOptions
    const path = `${userId}/proofs/${proofId}.pdf`
    if (!await draftIdle(supabase, userId, draft.id)) return busy()
    const { error: uploadError } = await supabase.storage
      .from(PROOF_BUCKET)
      .upload(path, Buffer.from(bytes), options)
    if (uploadError) throw new Error('Preview unavailable')
    if (!await registerSample(supabase, draft, quote, proofId, bytes, pageCount, generatedAt, () => files.verify())) {
      return NextResponse.json({ error: reviewAgain }, { status: 409 })
    }

    // An interrupted registration can leave an unapproved row. Never return
    // its handle when the original is no longer available to this viewer.
    await publication.confirm()
    return NextResponse.json({
      pricing: quote.pricing,
      proofId,
      proofUrl: '/api/orders/proof?id=' + proofId,
      formatId,
      generatedAt,
    }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof ArtworkReview || error instanceof TextReview) {
      return NextResponse.json({ error: error.message }, {
        status: 400, headers: { 'Cache-Control': 'private, no-store' },
      })
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data' },
        { status: 400, headers: { 'Cache-Control': 'private, no-store' } }
      )
    }
    return NextResponse.json(
      { error: 'Proof generation failed' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store' } }
    )
  }
})
