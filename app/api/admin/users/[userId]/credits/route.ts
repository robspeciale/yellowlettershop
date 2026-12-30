import { NextResponse } from 'next/server'
import { withAdmin } from '@/lib/admin/require-admin'
import { createServiceClient } from '@/utils/supabase/service'
import { id } from '@/lib/admin/history-contract'
import { invalidRead, missingRecord, withStaffHistory } from '@/lib/admin/history-access'
import { hasAccount } from '@/lib/admin/account-profile'
import { creditHistory } from '@/lib/admin/credit-history'
import { addUserCredit } from '@/lib/admin/credit-entry'
import { entryRequest } from '@/lib/admin/credit-contract'
import { historyHeaders, noCache } from '@/lib/orders/history-page'

export const GET = withStaffHistory(async (_request,url)=>{
  const key=id.safeParse(url.pathname.split('/').at(-2))
  if (!key.success || url.search) return invalidRead()
  const db=createServiceClient()
  if (!await hasAccount(db,key.data)) return missingRecord()
  const data=await creditHistory(db,key.data)
  if (!data) throw Error('Credit history unavailable')
  return NextResponse.json({data})
})

export const POST=withAdmin(async (request,admin)=>{
  const url=new URL(request.url)
  const key=id.safeParse(url.pathname.split('/').at(-2))
  const headers=historyHeaders(request,admin.userId)
  const review=()=>NextResponse.json({error:'Check the account and activity log before another adjustment.'},
    {status:409,headers:noCache})
  if (!headers)return review()
  const input=entryRequest.safeParse(await request.json().catch(()=>null))
  if (!input.success || !key.success || url.search) {
    return NextResponse.json({error:'Invalid account adjustment.'},{status:400,headers})
  }
  try {
    const receipt=await addUserCredit(createServiceClient(),key.data,input.data,admin.userId)
    return receipt ? NextResponse.json({data:receipt},{status:201,headers}) : review()
  } catch {
    return review()
  }
})
