import { NextResponse } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'
import { approvedProducts, approvedPrinter, isCatalogChoice } from '@/lib/orders/production-check'
import { loadPricingConfig } from '@/lib/orders/pricing-config'

export const GET = withAuth(async () => {
  const headers = { 'Cache-Control': 'private, no-store' }
  try {
    if (approvedProducts.length) {
      const db = createClient()
      const rates = await loadPricingConfig(db)
      for (const candidate of approvedProducts) {
        if (!isCatalogChoice(candidate) || !rates.forProduct(candidate, candidate.minimum) || !await approvedPrinter(db, candidate)) continue
        const { format, orientation } = candidate
        return NextResponse.json({ product: { format, orientation } }, { headers })
      }
    }
    return NextResponse.json({ product: null }, { headers })
  } catch {
    return NextResponse.json({ error: 'Printing is unavailable.' }, { headers, status: 503 })
  }
})
