import { createHmac, timingSafeEqual } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { z } from 'zod'

export const runtime = 'nodejs'

const legacyEvent = z.enum([
  'campaign.created', 'campaign.status_changed', 'order.payment_captured',
  'mailing_list.updated', 'records.imported',
])

function reject(status: number, error: string) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })
}

// A valid signature identifies a message. It supplies no independent evidence
// of a payment, production release, mailing or validation. Dedicated provider
// routes handle their own events. This legacy endpoint never forwards them.
export async function POST(request: NextRequest) {
  const signature = request.headers.get('x-yls-signature')
  const type = request.headers.get('x-yls-event-type')
  if (!signature || !type) return reject(400, 'Missing required headers')

  const secret = process.env.WEBHOOK_SECRET
  if (!secret?.trim()) return reject(503, 'Webhook unavailable')
  const digest = /^(?:sha256=)?([a-fA-F0-9]{64})$/.exec(signature)
  if (!digest) return reject(401, 'Invalid signature')

  try {
    const payload = await request.text()
    const expected = createHmac('sha256', secret).update(payload, 'utf8').digest()
    if (!timingSafeEqual(expected, Buffer.from(digest[1], 'hex'))) return reject(401, 'Invalid signature')
    if (!legacyEvent.safeParse(type).success) return reject(400, 'Unknown event type')
    if (!z.object({}).safeParse(JSON.parse(payload)).success) return reject(400, 'Invalid event')
  } catch {
    return reject(400, 'Invalid event')
  }
  return reject(409, 'This webhook cannot verify the event. No changes were made.')
}

export async function GET() {
  return reject(503, 'Legacy webhook processing is unavailable.')
}
