import { NextResponse } from 'next/server'
import { invalidRead, withStaffHistory } from '@/lib/admin/history-access'
import { dashboardQuery } from '@/lib/admin/dashboard-contract'
import { getDashboard } from '@/lib/admin/analytics-service'

export const GET = withStaffHistory(async (_request,url)=>{
  const params=Object.fromEntries(url.searchParams)
  const query=dashboardQuery.safeParse(params)
  if (!query.success || url.searchParams.size!==Object.keys(params).length) return invalidRead()
  return NextResponse.json(await getDashboard(query.data))
})
