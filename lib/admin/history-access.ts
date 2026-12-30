import { NextRequest, NextResponse } from 'next/server'
import { withAdmin } from './require-admin'
import { historyHeaders, noCache } from '@/lib/orders/history-page'
import { accessHeader } from './history-contract'

type StaffRead = (request:NextRequest, url:URL) => Promise<NextResponse>
export function invalidRead() {
  return NextResponse.json({ error:'Invalid history request' }, { status:400 })
}
export function missingRecord() {
  return NextResponse.json({ error:'Record not found' }, { status:404 })
}

// Access checks run through the same administrator guard as the original read.
// The viewer hint can only narrow access, never choose the authenticated viewer.
export function withStaffHistory(handler:StaffRead) {
  const read = withAdmin(async(request, admin)=>{
    const headers = historyHeaders(request,admin.userId)
    if (!headers) return NextResponse.json({error:'Account changed'}, {status:409})
    const response = request.headers.get(accessHeader)==='1'
      ? new NextResponse(null,{status:204}) : await handler(request,new URL(request.url))
    for (const [key,value] of Object.entries(headers)) response.headers.set(key,value)
    return response
  })
  return async (request:NextRequest)=>{
    try {
      const result = await read(request)
      result.headers.set('Cache-Control',noCache['Cache-Control'])
      return result
    } catch {
      return NextResponse.json({error:'History unavailable. Try again.'},{status:503,headers:noCache})
    }
  }
}
