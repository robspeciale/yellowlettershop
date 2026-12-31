import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CheckoutError } from './checkout-errors'
import {
  DEFAULT_PRICING,
  type PricingConfig,
  type MailPieceFormat,
  type PaperStock,
  type Finish,
  type PostageType,
} from './pricing'

interface PricingRow {
  category: string
  key: string
  unit_amount: number | null
  tier_config: unknown
  metadata: Record<string, unknown> | null
  is_active: boolean
}

/** Deep clone so per-key DB overrides never mutate the shared default. */
function cloneDefault(): PricingConfig {
  return {
    printing: { ...DEFAULT_PRICING.printing },
    paperStock: { ...DEFAULT_PRICING.paperStock },
    finish: { ...DEFAULT_PRICING.finish },
    postage: { ...DEFAULT_PRICING.postage },
    shipping: {
      ship_processed: { ...DEFAULT_PRICING.shipping.ship_processed },
      full_service: { ...DEFAULT_PRICING.shipping.full_service },
    },
    volumeDiscounts: DEFAULT_PRICING.volumeDiscounts.map((t) => ({ ...t })),
  }
}

function applyRow(cfg: PricingConfig, row: PricingRow): void {
  const amt = row.unit_amount
  switch (row.category) {
    case 'mail_piece':
      if (Object.hasOwn(cfg.printing, row.key) && typeof amt === 'number') cfg.printing[row.key as MailPieceFormat] = amt
      break
    case 'paper_stock':
      if (Object.hasOwn(cfg.paperStock, row.key) && typeof amt === 'number') cfg.paperStock[row.key as PaperStock] = amt
      break
    case 'finish':
      if (Object.hasOwn(cfg.finish, row.key) && typeof amt === 'number') cfg.finish[row.key as Finish] = amt
      break
    case 'postage':
      if (Object.hasOwn(cfg.postage, row.key) && typeof amt === 'number') cfg.postage[row.key as PostageType] = amt
      break
    case 'shipping': {
      const perPiece = Number((row.metadata as { perPiece?: unknown })?.perPiece ?? 0)
      if (row.key === 'ship_processed' && typeof amt === 'number') {
        cfg.shipping.ship_processed = { base: amt, perPiece }
      } else if (row.key === 'full_service' && typeof amt === 'number') {
        cfg.shipping.full_service = { base: amt, perPiece }
      }
      break
    }
    case 'volume_discount': {
      // tier_config: [{ min, max, price(percent) }] → { minQuantity, discount }
      const tiers = Array.isArray(row.tier_config) ? (row.tier_config as Array<{ min?: number; price?: number }>) : null
      if (tiers?.length) {
        cfg.volumeDiscounts = tiers
          .filter((t) => typeof t.min === 'number' && typeof t.price === 'number')
          .map((t) => ({ minQuantity: t.min as number, discount: (t.price as number) / 100 }))
          .sort((a, b) => b.minQuantity - a.minQuantity)
      }
      break
    }
  }
}

function assertPricingRow(row: PricingRow): void {
  const cents = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
  if (['mail_piece', 'paper_stock', 'finish', 'postage', 'shipping'].includes(row.category) && !cents(row.unit_amount)) {
    throw new Error('Invalid pricing rate')
  }
  if (row.category === 'shipping' && !cents(row.metadata?.perPiece ?? 0)) {
    throw new Error('Invalid shipping rate')
  }
  if (row.category === 'volume_discount') {
    if (!Array.isArray(row.tier_config) || !row.tier_config.length) throw new Error('Invalid discount tiers')
    const quantities = new Set<number>()
    for (const value of row.tier_config) {
      const tier = value as { min?: unknown; price?: unknown } | null
      if (!tier || !cents(tier.min) || Number(tier.min) < 1 ||
          typeof tier.price !== 'number' || !Number.isFinite(tier.price) || tier.price < 0 || tier.price > 100 ||
          quantities.has(Number(tier.min))) throw new Error('Invalid discount tier')
      quantities.add(Number(tier.min))
    }
  }
}

/**
 * Build the live pricing config from the admin-managed pricing_config table,
 * overlaying active rows onto the existing default rates. Estimates retain
 * their fallback; checkout must fail closed on failed reads or invalid rates.
 * A successful empty query still means the documented default rate schedule.
 */
export async function loadPricingConfig(
  supabase: SupabaseClient,
  options: { strict?: boolean } = {},
): Promise<PricingConfig> {
  try {
    const { data, error } = await supabase
      .from('pricing_config')
      .select('category, key, unit_amount, tier_config, metadata, is_active')
      .eq('is_active', true)
    if (error || !Array.isArray(data)) throw new Error('Pricing read failed')
    const cfg = cloneDefault()
    for (const row of data as PricingRow[]) {
      if (options.strict) assertPricingRow(row)
      applyRow(cfg, row)
    }
    return cfg
  } catch {
    if (options.strict) throw new CheckoutError(503, 'Current pricing is unavailable. Try again later.')
    return DEFAULT_PRICING
  }
}
