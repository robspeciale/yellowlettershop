import { NextRequest,NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin/require-admin'
import { localReviewGuard,shadowResponse } from '@/lib/fulfillment/shadow-http'
import { matchesBackup } from '@/lib/fulfillment/pilot-contact'
import { digest } from '@/lib/fulfillment/shadow-review'

export const runtime='nodejs'
export const dynamic='force-dynamic'

async function review(request:NextRequest) {
  const denied=localReviewGuard(request)
  if (denied) return denied
  const admin=await requireAdmin(request)
  if (admin instanceof NextResponse) return admin
  if (matchesBackup(admin.user)) {
    return NextResponse.json({error:'Use the local incident desk.'},{status:403,headers:{'Cache-Control':'private, no-store'}})
  }
  return shadowResponse(request,{role:admin.role,actor:'staff-'+digest(admin.userId).slice(0,12)})
}

export const GET=review
export const POST=review
