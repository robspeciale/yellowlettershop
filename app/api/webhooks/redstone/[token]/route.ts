import { NextRequest, NextResponse } from 'next/server'
import { createHash, timingSafeEqual } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { createServiceClient } from '@/utils/supabase/service'
import { extractCallbackFields, redstoneAck, redstoneError } from '@/lib/fulfillment/redstone-status-core'

export const dynamic = 'force-dynamic'

function tokenMatches(provided: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(provided), digest(expected))
}

const unavailable = () =>
  NextResponse.json(redstoneError('Could not save the callback'), { status: 503 })

/**
 * A receipt acknowledges storage only. The current callback identifies our order,
 * not a particular print attempt, proof revision or supplier event sequence.
 * Keep the update for verification. Never mutate a dispatch by arrival order.
 */
export async function POST(request: NextRequest, context: { params: Promise<{ token: string }> }) {
  const expected = process.env.REDSTONE_WEBHOOK_TOKEN
  const { token } = await context.params
  if (!expected || expected.length < 32) {
    return NextResponse.json(redstoneError('Endpoint not configured'), { status: 503 })
  }
  if (!tokenMatches(token, expected)) {
    return NextResponse.json(redstoneError('Unauthorized'), { status: 401 })
  }

  try {
    const db = createServiceClient()
    const raw = await request.text()
    let payload: unknown
    let malformed = false
    try {
      payload = JSON.parse(raw)
    } catch {
      malformed = true
      payload = { unparsed: raw.slice(0, 4000) }
    }
    const fields = extractCallbackFields(payload)
    const id = z.string().uuid().safeParse(fields.externalOrderId)
    let orderId: string | null = null
    if (id.success) {
      const order = await db.from('orders').select('id').eq('id', id.data).maybeSingle()
      if (order.error) return unavailable()
      orderId = order.data?.id ?? null
    }

    let outcome = 'review'
    let detail = 'Verify supplier job, dispatch, files, quantity and latest tracking with the printer.'
    if (malformed || !fields.externalOrderId || !fields.status) {
      outcome = 'rejected'
      detail = malformed ? 'Invalid JSON' : 'Invalid order ID or status'
    } else if (!orderId) {
      outcome = 'unmatched'
      detail = 'No matching order'
    }

    // Only exact deliveries collide. Keep changed tracking, supplier references
    // and any as-yet undocumented event fields as separate evidence.
    const key = orderId && outcome === 'review'
      ? 'receipt:' + createHash('sha256').update(raw).digest('hex') : null
    const row = {
      source: 'redstone',
      order_id: orderId,
      external_order_id: fields.externalOrderId,
      raw_status: fields.rawStatus,
      mapped_status: fields.status,
      tracking_number: fields.trackingNumber,
      tracking_carrier: fields.trackingCarrier,
      payload: payload ?? { unparsed: raw },
      source_ip: request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
      dedupe_key: key, outcome, detail,
    }
    const saved = await db.from('vendor_status_callbacks').insert(row).select('id').single()
    if (saved.error) {
      if (!key || saved.error.code !== '23505') return unavailable()
      const prior = await db.from('vendor_status_callbacks').select('order_id,payload')
        .eq('source', row.source).eq('dedupe_key', key).single()
      if (prior.error || prior.data?.order_id !== orderId || !isDeepStrictEqual(prior.data?.payload, row.payload)) {
        return unavailable()
      }
    } else if (!saved.data?.id) {
      return unavailable()
    }
    if (outcome === 'rejected') return NextResponse.json(redstoneError(detail), { status: 400 })
    if (outcome === 'unmatched') return NextResponse.json(redstoneError('Unknown order id'))
    return NextResponse.json(redstoneAck())
  } catch {
    return unavailable()
  }
}
