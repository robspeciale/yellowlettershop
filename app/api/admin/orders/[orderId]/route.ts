import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/admin/require-admin';
import { getOrderDetail } from '@/lib/admin/order-service';
import { id } from '@/lib/admin/history-contract'
import { invalidRead, missingRecord, withStaffHistory } from '@/lib/admin/history-access'

export const GET = withStaffHistory(async (_request,url)=>{
  const key=id.safeParse(url.pathname.split('/').at(-1))
  if (!key.success || url.search) return invalidRead()
  const data=await getOrderDetail(key.data)
  return data ? NextResponse.json({data}) : missingRecord()
})

export const PATCH = withAdmin(async () =>
  NextResponse.json({ error: 'Order status requires a verified payment or printer update.' }, { status: 409 })
)
