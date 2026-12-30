import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { historyHeaders, noCache, viewerHeader } from '@/lib/orders/history-page'
import { showPaymentReview } from '@/lib/orders/payment-review'
import { withAuth } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'
import { checkoutAssociation } from '@/lib/payments/checkout-link'
import { PaymentConflict } from '@/lib/payments/order-payment'
import { checkCustomerShipments, ownerSummary } from '@/lib/orders/customer-fulfillment'

/** Fetch a single order (owner-scoped) for the status/success pages. */
export const GET = withAuth(async (req: NextRequest, { userId }) => {
  try {
    const headers = historyHeaders(req, userId)
    if (!headers) return NextResponse.json({ error:'Account changed. Sign in again.' }, { status:409, headers:noCache })
    const orderId = req.nextUrl.pathname.split('/').pop()
    if (!orderId) {
      return NextResponse.json({ error: 'Order id required' }, { status: 400, headers:noCache })
    }

    const supabase = createClient()
    const { data, error } = await supabase
      .from('orders')
      .select('id, created_by, status, metadata, submitted_at, created_at, proof_urls, proof_approved_at, proof_approved_by, payment_status, stripe_payment_intent_id, amount_authorized, amount_captured, amount_refunded, captured_at, refunded_at, total_cost, record_count, mail_class, postage_type')
      .eq('id', orderId)
      .eq('created_by', userId)
      .single()

    if (error || !data || data.created_by !== userId || data.id !== orderId) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404, headers:noCache })
    }

    // A receipt or a partial update is not enough to show a customer's tracking.
    const original = ownerSummary(userId, data, data.metadata?.proof_sha256)
    const [order] = await checkCustomerShipments(userId, [original], data)
    await showPaymentReview(supabase, data, order)
    return NextResponse.json({ order }, { headers })
  } catch {
    console.error('Could not load order status')
    return NextResponse.json({ error: 'Failed to load order' }, { status: 500, headers:noCache })
  }
})

const recovery = z.object({ action:z.literal('restore_link') }).strict()

// This action can only repair the link for the signed-in owner's original
// checkout. Proof generation, rejection and approval require separate requests.
export const POST = withAuth(async (req:NextRequest,{userId})=>{
  const headers=historyHeaders(req,userId)
  const fail=(status:number,error:string)=>NextResponse.json({error},{status,headers:noCache})
  if (!headers || !req.headers.has(viewerHeader)) return fail(409,'Account changed. Sign in again.')
  const id=z.string().uuid().safeParse(req.nextUrl.pathname.split('/').at(-1))
  if (!id.success || req.nextUrl.search || req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
      !recovery.safeParse(await req.json().catch(()=>null)).success) return fail(400,'Invalid order request.')
  try {
    const db=createClient()
    const {data,error}=await db.from('orders').select('*').eq('id',id.data).eq('created_by',userId).maybeSingle()
    if (error) return fail(503,'Unable to check this order.')
    if (!data || data.id!==id.data || data.created_by!==userId) return fail(404,'Order not found.')
    await checkoutAssociation(db,userId,data,'restore')
    return NextResponse.json({linked:true},{headers})
  } catch(error) {
    if (error instanceof PaymentConflict) return fail(409,'Check the original order with support before continuing.')
    return fail(503,'Refresh this order to check the original payment link.')
  }
})
