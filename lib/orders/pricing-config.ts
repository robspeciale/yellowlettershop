import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { letterPrice } from './letter-price'
import type { PricingConfig } from './pricing'
import type { PrintProduct } from './production-check'

type PricingRow = {
  category: string
  key: string
  pricing_model: string
  unit_amount: number | null
  tier_config: unknown
  metadata: unknown
}

export type ActivePricing = {
  // The order quantity selects the published price for a letter.
  forProduct(product: PrintProduct | undefined, quantity: number): PricingConfig | null
}

const tiersSchema = z.array(z.object({
  min: z.number().int().safe().positive(),
  max: z.number().int().safe().positive().nullable(),
  price: z.number().int().min(0).max(100),
})).nonempty()

function printingDiscounts(rows: PricingRow[]): PricingConfig['volumeDiscounts'] | null {
  const discounts = rows.filter(row => row.category === 'volume_discount' && row.key === 'printing_discount')
  if (!discounts.length) return []
  if (discounts.length !== 1 || discounts[0].pricing_model !== 'volume_discount') return null
  const parsed = tiersSchema.safeParse(discounts[0].tier_config)
  if (!parsed.success) return null
  const tiers = parsed.data.sort((a, b) => a.min - b.min)
  let previousMax = 0
  for (const { min, max } of tiers) {
    if (min <= previousMax || (max != null && max < min)) return null
    previousMax = max ?? Infinity
  }
  return tiers.map(t => ({ minQuantity: t.min, maxQuantity: t.max ?? undefined, percentage: t.price }))
}

// Validate and calculate against the very same rows. A later checkout stage
// reads the table again and compares its quote with the customer's approval.
export async function loadPricingConfig(supabase: SupabaseClient): Promise<ActivePricing> {
  const { data, error, count } = await supabase.from('pricing_config')
    .select('category, key, pricing_model, unit_amount, tier_config, metadata', { count: 'exact' })
    .in('category', ['mail_piece', 'paper_stock', 'finish', 'postage', 'shipping', 'volume_discount'])
    .eq('is_active', true)
  // A truncated result could hide a discount and overcharge the customer.
  if (error || !data || count !== data.length) throw new Error('Price lookup failed')
  const rows: PricingRow[] = data
  const volumeDiscounts = printingDiscounts(rows)
  const one = (category: string, key: string) => {
    const found = rows.filter(r => r.category === category && r.key === key)
    return found.length === 1 ? found[0] : null
  }
  const unit = (category: string, key: string, minimum: number) => {
    const row = one(category, key)
    const cents = row?.unit_amount
    return row?.pricing_model === 'per_unit' && cents != null && Number.isSafeInteger(cents) && cents >= minimum
      ? cents : null
  }
  const shipping = one('shipping', 'full_service')
  const included = shipping?.pricing_model === 'flat' && shipping.unit_amount === 0 &&
    z.object({ perPiece: z.literal(0).optional() }).safeParse(shipping.metadata ?? {}).success

  return {
    forProduct(product, quantity) {
      if (!product || !volumeDiscounts || !included) return null
      if (product.format === 'letter_8_5x11') {
        // A letter has one published price that includes postage and any volume
        // saving. Show the postage part, and call the rest printing, so the two
        // always add up to the published price. Add no further discount.
        const total = letterPrice(quantity, product.postage)
        const postage = unit('postage', product.postage, 1)
        if (total == null || postage == null || postage >= total) return null
        return {
          printing: { [product.format]: total - postage },
          paperStock: { [product.stock]: 0 },
          finish: { [product.finish]: 0 },
          postage: { [product.postage]: postage },
          shipping: { full_service: { base: 0, perPiece: 0 } },
          volumeDiscounts: [],
        }
      }
      const print = unit('mail_piece', product.format, 1)
      const stock = unit('paper_stock', product.stock, 0)
      const finish = unit('finish', product.finish, 0)
      const postage = unit('postage', product.postage, 1)
      if (print == null || stock == null || finish == null || postage == null) return null
      return {
        printing: { [product.format]: print },
        paperStock: { [product.stock]: stock },
        finish: { [product.finish]: finish },
        postage: { [product.postage]: postage },
        shipping: { full_service: { base: 0, perPiece: 0 } },
        volumeDiscounts,
      }
    },
  }
}
