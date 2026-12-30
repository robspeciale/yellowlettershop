import { z } from 'zod'
import { recordedCents } from '@/lib/payments/refund-history'

// Order rows and public results use dollars. Sum and rank using whole cents.

export interface RevenueOrderRow {
  amount_captured: number | null
  amount_refunded?: number | null
  captured_at?: string | null
  created_at?: string | null
  created_by?: string | null
}

export interface RevenueDay {
  date: string
  revenue: number
  orders: number
}

export interface CustomerTotal {
  userId: string
  total: number
  orderCount: number
}

/**
 * Capture-time for bucketing. Legacy rows predate `captured_at`, so fall back
 * to creation time. (`orders` has NO updated_at column — never reference one.)
 */
const timestamp = z.string().datetime({ offset:true })
function captureDate(row: RevenueOrderRow): string {
  const value = timestamp.safeParse(row.captured_at ?? row.created_at)
  const time = value.success ? Date.parse(value.data) : NaN
  if (!Number.isFinite(time)) throw new Error('Invalid capture date')
  const day = new Date(time).toISOString().split('T')[0]
  if (day.length !== 10) throw new Error('Invalid capture date')
  return day
}

function netCents(row: RevenueOrderRow): number | null {
  const captured = row.amount_captured === null ? 0 : recordedCents(row.amount_captured)
  const refunded = recordedCents(row.amount_refunded ?? 0)
  if (captured === null || refunded === null || refunded > captured) throw new Error('Invalid recorded amount')
  return row.amount_captured === null ? null : captured - refunded
}

function dollars(cents: number) {
  // At the upper end of safe integer cents, adjacent amounts can become
  // the same dollar value. Never present a total that drops a cent.
  const value = cents / 100
  if (recordedCents(value) !== cents) throw new Error('Invalid recorded total')
  return value
}

/** Net dollars actually collected: captured minus refunded. */
export function netRevenue(rows: RevenueOrderRow[]): number {
  return dollars(rows.reduce((sum, row) => sum + (netCents(row) ?? 0), 0))
}

function grouped(rows: RevenueOrderRow[], key: (row:RevenueOrderRow) => string | null | undefined) {
  const groups = new Map<string, { cents:number; orders:number }>()
  for (const row of rows) {
    const cents = netCents(row)
    if (cents === null) continue
    const id = key(row)
    if (!id) continue
    const total = groups.get(id) ?? { cents:0, orders:0 }
    total.cents += cents
    total.orders++
    groups.set(id, total)
  }
  return [...groups]
}

/** Daily revenue series, ascending by date. Uncaptured orders are excluded. */
export function revenueByDay(rows: RevenueOrderRow[]): RevenueDay[] {
  return grouped(rows, captureDate)
    .map(([date, totals]) => ({ date, revenue:dollars(totals.cents), orders:totals.orders }))
    .sort((a, b) => a.date.localeCompare(b.date))
}

/** Lifetime spend per customer, highest first. Uncaptured orders excluded. */
export function topCustomerTotals(rows: RevenueOrderRow[]): CustomerTotal[] {
  return grouped(rows, row => row.created_by)
    .sort(([a,left], [b,right]) => right.cents - left.cents || (a < b ? -1 : a > b ? 1 : 0))
    .map(([userId, totals]) => ({ userId, total:dollars(totals.cents), orderCount:totals.orders }))
}
