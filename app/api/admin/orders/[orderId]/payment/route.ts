import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { withAdmin } from '@/lib/admin/require-admin'
import type { AdminUser } from '@/lib/admin/types'
import { createClient } from '@/utils/supabase/service'
import { requireStripe } from '@/lib/payments/stripe-config'
import { refundPayment } from '@/lib/payments/order-payment'
import { historyHeaders, noCache } from '@/lib/orders/history-page'

const requestSchema = z.object({
  action: z.literal('refund'), paymentIntentId: z.string().regex(/^pi_[A-Za-z0-9]+$/),
  operationId: z.string().uuid(), amount: z.number().int().positive().safe(),
  expectedRefundedCents: z.number().int().nonnegative().safe(),
  reason: z.string().trim().max(500).optional(),
}).strict()

export const POST = withAdmin(async (request: NextRequest, admin: AdminUser) => {
  const headers = historyHeaders(request,admin.userId)
  if (!headers) return NextResponse.json({error:'Account changed.'},{status:409,headers:noCache})
  const order = z.string().uuid().safeParse(new URL(request.url).pathname.split('/').at(-2))
  const body = requestSchema.safeParse(await request.json().catch(() => null))
  if (!order.success || !body.success) {
    return NextResponse.json({ error: 'Only a valid refund request is allowed.' }, { status: 400, headers })
  }
  try {
    const status = await refundPayment(createClient(), requireStripe(), admin.userId, order.data, body.data)
    const pending = status === 'reserved' || status === 'pending'
    return NextResponse.json({ status, operationId:body.data.operationId }, { status:pending ? 202 : 200, headers })
  } catch {
    console.error('Refund requires reconciliation', order.data, body.data.operationId)
    return NextResponse.json({ error: 'Check the refund record before trying again.' }, { status: 409, headers })
  }
})
