import { NextResponse } from 'next/server'
import { z } from 'zod'
import { withAdmin } from '@/lib/admin/require-admin'
import { id } from '@/lib/admin/history-contract'
import { invalidRead, missingRecord, withStaffHistory } from '@/lib/admin/history-access'
import { hasAccount, verifiedAccount } from '@/lib/admin/account-profile'
import { recentNotes } from '@/lib/admin/account-history'
import { addUserNote } from '@/lib/admin/user-service'
import { historyHeaders, noCache } from '@/lib/orders/history-page'
import { createServiceClient } from '@/utils/supabase/service'

export const GET = withStaffHistory(async (_request,url)=>{
  const key = id.safeParse(url.pathname.split('/').at(-2))
  if (!key.success || url.search) return invalidRead()
  const db = createServiceClient()
  if (!await hasAccount(db,key.data)) return missingRecord()
  const data = await recentNotes(db,key.data)
  if (!data) throw Error('Notes unavailable')
  return NextResponse.json({data})
})

const noteRequest = z.object({content:z.string().max(5000).trim().min(1)}).strict()

export const POST = withAdmin(async (request,admin)=>{
  const headers = historyHeaders(request,admin.userId)
  const review = ()=>NextResponse.json({error:'Check this account and its notes before adding another note.'},
    {status:409,headers:noCache})
  if (!headers) return review()
  const url = new URL(request.url)
  const key = id.safeParse(url.pathname.split('/').at(-2))
  const input = noteRequest.safeParse(await request.json().catch(()=>null))
  if (!key.success || url.search || !input.success) {
    return NextResponse.json({error:'Invalid account or note.'},{status:400,headers})
  }
  try {
    if (!await verifiedAccount(createServiceClient(),key.data)) return review()
    const note = await addUserNote(key.data,input.data.content,admin.userId)
    const data = z.object({id,user_id:z.literal(key.data)}).parse(note)
    return NextResponse.json({data},{status:201,headers})
  } catch {
    return review()
  }
})
