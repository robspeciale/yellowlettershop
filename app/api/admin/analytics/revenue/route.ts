import { NextResponse } from 'next/server'
import { invalidRead, withStaffHistory } from '@/lib/admin/history-access'
import { period } from '@/lib/admin/dashboard-contract'
import { getRevenueTimeline } from '@/lib/admin/analytics-service'

export const GET = withStaffHistory(async (_request,url)=>{
  const params=Object.fromEntries(url.searchParams)
  const query=period.safeParse(params)
  if (!query.success || url.searchParams.size!==Object.keys(params).length) return invalidRead()
  const data=await getRevenueTimeline(query.data.days)
  return NextResponse.json({data})
})
