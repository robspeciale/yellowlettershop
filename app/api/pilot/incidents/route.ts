import { NextRequest,NextResponse } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { localReviewGuard,shadowResponse } from '@/lib/fulfillment/shadow-http'
import { isVerifiedBackup } from '@/lib/fulfillment/pilot-contact'
import { digest } from '@/lib/fulfillment/shadow-review'

export const runtime='nodejs'
export const dynamic='force-dynamic'

const incidentDesk=withAuth(async(request,{user,userId})=>{
  if (!isVerifiedBackup(user)) {
    return NextResponse.json({error:'This desk is restricted.'},{status:403,headers:{'Cache-Control':'private, no-store'}})
  }
  return shadowResponse(request,{role:'backup',actor:'staff-'+digest(userId).slice(0,12)})
})

function handle(request:NextRequest) {
  return localReviewGuard(request) ?? incidentDesk(request,{})
}

export const GET=handle
export const POST=handle
