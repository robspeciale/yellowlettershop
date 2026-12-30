import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { withAuth } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'
import { mailingSchema } from '@/lib/orders/mailing-options'
import { estimateRequestSchema } from '@/lib/orders/mailing-estimate'
import { calculatePricing, UnavailableFormatError } from '@/lib/orders/pricing'
import { approvedPrinter, approvedProduct } from '@/lib/orders/production-check'
import { loadPricingConfig } from '@/lib/orders/pricing-config'

const PricingRequestSchema = z.object({
  mailingOptions: mailingSchema,
  recordCount: z.number().int().positive()
})

export const POST = withAuth(async (req: NextRequest) => {
  const headers = { 'Cache-Control': 'private, no-store' }
  const unavailable = () => NextResponse.json(
    { error: 'This printing combination is unavailable. Keep your draft.' }, { status: 409, headers })
  try {
    const body = await req.json().catch(() => null)
    // Older callers still receive the original PricingResult. Never downgrade
    // a malformed wizard request to a legacy estimate with default options.
    const request = body && typeof body === 'object' && ('requestId' in body || 'orientation' in body)
      ? estimateRequestSchema.parse(body) : PricingRequestSchema.parse(body)
    const { mailingOptions, recordCount } = request
    const product = approvedProduct(mailingOptions, recordCount)
    if (!product || ('orientation' in request && product.orientation !== request.orientation)) return unavailable()
    const db = createClient()
    const config = (await loadPricingConfig(db)).forProduct(product, recordCount)
    if (!config || !await approvedPrinter(db, product)) return unavailable()
    const result = calculatePricing(mailingOptions, recordCount, config)
    return NextResponse.json('requestId' in request
      ? { ...result, requestId: request.requestId, selection: { ...request.mailingOptions, orientation: request.orientation } }
      : result, { headers })
  } catch (error) {
    if (error instanceof UnavailableFormatError) return NextResponse.json({ error: error.message }, { status: 409, headers })

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid request data' },
        { status: 400, headers }
      )
    }

    return NextResponse.json(
      { error: 'Pricing calculation failed' },
      { status: 500, headers }
    )
  }
})

// No generic price examples. Every estimate requires an eligible product and quantity.
export const GET = withAuth(async () => NextResponse.json(
  { error: 'Select the mailing options and quantity to get an estimate.' },
  { status: 405, headers: { Allow: 'POST' } }
))
