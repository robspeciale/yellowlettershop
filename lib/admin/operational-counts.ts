import type { SupabaseClient } from '@supabase/supabase-js'
import type { ActivityCounts } from './dashboard-contract'

export function monthStarts(now:number) {
  const date = new Date(now)
  const start=(offset:number)=>Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+offset,1)
  return { current:start(0), prior:start(-1) }
}

// Count records only. An unavailable count is different from an empty table.
// The month boundary is exclusive so the final fractional second is included.
export async function operationalCounts(db:SupabaseClient,now:number):Promise<ActivityCounts> {
  const {current,prior}=monthStarts(now)
  const iso=(at:number)=>new Date(at).toISOString()
  const totals=async (table:'orders'|'user_profiles')=>{
    const count=()=>db.from(table).select('id',{head:true,count:'exact'})
    const [total,thisMonth,lastMonth]=(await Promise.allSettled([
      count(),
      count().gte('created_at',iso(current)).lte('created_at',iso(now)),
      count().gte('created_at',iso(prior)).lt('created_at',iso(current)),
    ])).map(result=>{
      if (result.status!=='fulfilled' || result.value.error) return null
      const n=result.value.count
      return n!==null && Number.isSafeInteger(n) && n>=0 ? n : null
    })
    // Concurrent changes can make separately counted windows disagree.
    if (total!==null && (thisMonth??0)+(lastMonth??0)>total) {
      return {total:null,thisMonth:null,lastMonth:null}
    }
    return {total,thisMonth,lastMonth}
  }
  const [orders,users]=await Promise.all([totals('orders'),totals('user_profiles')])
  return {orders,users}
}
