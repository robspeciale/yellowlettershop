import { NextRequest, NextResponse } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'
import { checkCustomerShipments, ownerSummary } from '@/lib/orders/customer-fulfillment'
import { historyCursor, orderPage, noCache, historyHeaders } from '@/lib/orders/history-page'
import { z } from 'zod'

const fail = (error:string, status:number) => NextResponse.json({ error }, { status, headers:noCache })
const uuid = z.string().uuid()

async function countFor(db:ReturnType<typeof createClient>, table:'saved_designs'|'campaigns', owner:string) {
  try {
    const { count, error } = await db.from(table).select('id', { count:'exact', head:true })
      .eq(table === 'saved_designs' ? 'user_id' : 'created_by', owner)
    return !error && typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 ? count : null
  } catch {
    return null // One unavailable counter must not hide verified order history.
  }
}

export const GET = withAuth(async (req: NextRequest, { userId }) => {
  try {
    const headers = historyHeaders(req, userId)
    if (!headers) return fail('Account changed. Sign in again.', 409)
    const params = new URL(req.url).searchParams
    const parsed = orderPage.safeParse(Object.fromEntries(params))
    if (!parsed.success || new Set(params.keys()).size !== params.size) return fail('Invalid order page', 400)
    const { view, limit, at, before } = parsed.data
    const dashboard = view === 'dashboard'
    const size = dashboard ? 5 : limit ?? 50
    const db = createClient()
    let query = db.from('orders')
      .select('id,created_by,status,submitted_at,created_at,proof_urls,revision:metadata->>proof_sha256,proof_approved_by,proof_approved_at,payment_status,amount_authorized,amount_captured,total_cost,record_count,mail_class,postage_type', dashboard ? { count:'exact' } : {})
      .eq('created_by', userId)
    if (before && at) {
      // Both values are validated scalar values. No unparsed filter text is accepted.
      query = at === 'undated'
        ? query.is('created_at', null).lt('id', before)
        : query.or(`created_at.lt."${at}",and(created_at.eq."${at}",id.lt.${before}),created_at.is.null`)
    }
    const { data, count, error } = await query.order('created_at', { ascending:false, nullsFirst:false })
      .order('id', { ascending:false }).limit(size + 1)
    if (error || !Array.isArray(data) || data.length > size + 1 ||
        data.some(row => row.created_by !== userId || !uuid.safeParse(row.id).success) ||
        new Set(data.map(row => row.id)).size !== data.length) return fail('Failed to load orders', 500)

    const page = data.slice(0, size)
    const last = page[page.length - 1]
    const next = !dashboard && data.length > size ? historyCursor.parse({ at:last.created_at, id:last.id }) : null
    const orders = await checkCustomerShipments(userId, page.map(row => ownerSummary(userId, row, row.revision)))
    if (!dashboard) return NextResponse.json({ orders, next }, { headers })
    const [designs,campaigns] = await Promise.all([countFor(db,'saved_designs',userId),countFor(db,'campaigns',userId)])
    const total = typeof count === 'number' && Number.isSafeInteger(count) && count >= 0 &&
      Math.min(count, size + 1) === data.length ? count : null
    if (!page.length && total !== 0) return fail('Cannot verify recent orders', 500)
    return NextResponse.json({
      orders:orders.map(({id,submittedAt,recordCount,displayStatus})=>({id,submittedAt,recordCount,displayStatus})),
      next:null, counts:{ orders:total, designs, campaigns },
    }, { headers })
  } catch {
    return fail('Failed to load orders', 500)
  }
})
