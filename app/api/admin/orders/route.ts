import { NextResponse } from 'next/server'
import { listOrders } from '@/lib/admin/order-service'
import { filtersSchema } from '@/lib/admin/history-contract'
import { invalidRead, withStaffHistory } from '@/lib/admin/history-access'

export const GET = withStaffHistory(async (_request,{searchParams})=>{
  const filters=filtersSchema.safeParse(Object.fromEntries(searchParams))
  if (!filters.success || new Set(searchParams.keys()).size!==searchParams.size) return invalidRead()
  return NextResponse.json(await listOrders(filters.data))
})
