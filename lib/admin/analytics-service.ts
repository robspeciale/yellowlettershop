import { createServiceClient } from '@/utils/supabase/service'
import { recordedCents } from '@/lib/payments/refund-history'
import { netRevenue, revenueByDay, topCustomerTotals, type RevenueOrderRow } from './analytics-core'
import { analyticsResult, countResult, type RecordedPayments } from './dashboard-contract'
import { monthStarts, operationalCounts } from './operational-counts'
import { recordedCaptures } from './recorded-captures'

type DB=ReturnType<typeof createServiceClient>

function activity(rows:RevenueOrderRow[],days:number,now:number) {
  const byDate = new Map(revenueByDay(rows).map(r=>[r.date,r]))
  return Array.from({length:days},(_,i)=>{
    const date=new Date(now-(days-1-i)*86400000).toISOString().slice(0,10)
    return byDate.get(date) ?? {date,revenue:0,orders:0}
  })
}

async function customers(db:DB,rows:RevenueOrderRow[]) {
  const totals=topCustomerTotals(rows).slice(0,10)
  if (!totals.length) return []
  const owners=totals.map(r=>r.userId)
  const names=new Map<string,string|null>()
  const {data,error}=await db.from('user_profiles').select('user_id,full_name').in('user_id',owners)
  // A name is optional. A name for a different owner is never a substitute.
  if (!error && Array.isArray(data)) {
    for (const profile of data) {
      if (!owners.includes(profile.user_id) || names.has(profile.user_id)) throw Error('Invalid profile')
      names.set(profile.user_id,profile.full_name?.trim() || null)
    }
  }
  return totals.map(({userId,total,orderCount})=>({
    userId,fullName:names.get(userId)??null,orderCount,totalSpent:total,
  }))
}

async function summarize(db:DB,now:number,days:number):Promise<RecordedPayments> {
  // Derive every existing aggregate on this screen from the same set of rows.
  const rows=await recordedCaptures(db,now)
  const {current,prior}=monthStarts(now)
  const window=(start:number,end:number)=>netRevenue(rows.filter(row=>{
    const at=Date.parse(row.captured_at!)
    return at>=start && at<end
  }))
  const total=netRevenue(rows)
  const cents=recordedCents(total)
  if (cents===null) throw Error('Review recorded amounts')
  return {
    state:'recorded',revenue:{total,thisMonth:window(current,now+1),lastMonth:window(prior,current)},
    averageOrderValue:rows.length ? Math.round(cents/rows.length)/100 : null,
    capturedOrders:rows.length,
    timeline:activity(rows,days,now),
    topCustomers:await customers(db,rows),
  }
}

export async function getDashboard(query:{view:'counts'}|{days:number}) {
  const db=createServiceClient()
  const now=Date.now()
  const checkedAt=new Date(now).toISOString()
  const metrics=await operationalCounts(db,now)
  if ('view' in query) return countResult.parse({data:{metrics,checkedAt}})
  // Counts remain useful when historical amounts need separate reconciliation.
  try {
    const payments=await summarize(db,now,query.days)
    return analyticsResult.parse({data:{metrics,payments,checkedAt}})
  } catch {
    return analyticsResult.parse({data:{metrics,payments:{state:'review'},checkedAt}})
  }
}

export async function getRevenueTimeline(days:number) {
  const now=Date.now()
  const rows=await recordedCaptures(createServiceClient(),now)
  return activity(rows,days,now)
}
