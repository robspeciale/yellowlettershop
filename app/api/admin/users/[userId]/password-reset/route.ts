import { NextResponse } from 'next/server'
import { withAdmin } from '@/lib/admin/require-admin'
import { verifiedAccount } from '@/lib/admin/account-profile'
import { id } from '@/lib/admin/history-contract'
import { resetUserPassword } from '@/lib/admin/user-service'
import { historyHeaders, noCache } from '@/lib/orders/history-page'
import { createServiceClient } from '@/utils/supabase/service'

export const POST = withAdmin(async (request,admin)=>{
  const headers = historyHeaders(request,admin.userId)
  const review = ()=>NextResponse.json({error:'Check the account and activity log before another recovery request.'},
    {status:409,headers:noCache})
  if (!headers) return review()
  const url = new URL(request.url)
  const key = id.safeParse(url.pathname.split('/').at(-2))
  if (!key.success || url.search || (await request.text().catch(()=>null))!=='') {
    return NextResponse.json({error:'Invalid account recovery request.'},{status:400,headers})
  }
  try {
    if (!await verifiedAccount(createServiceClient(),key.data)) return review()
    await resetUserPassword(key.data,admin.userId)
    return NextResponse.json({success:true,delivery:'unconfirmed',userId:key.data},{headers})
  } catch {
    return review()
  }
})
