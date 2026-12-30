import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin/require-admin'
import { matchesBackup } from '@/lib/fulfillment/pilot-contact'
import { localGuard, localJson, localStaffResponse } from '@/lib/paf/local'

export const runtime='nodejs'
export const dynamic='force-dynamic'

async function review(request:NextRequest) {
  const denied=localGuard(request)
  if(denied)return denied
  if(!/^http:\/\/(localhost|127\.0\.0\.1):42440\/?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL??'')){
    return localJson('Unavailable.',404)
  }
  const admin=await requireAdmin(request)
  if(admin instanceof NextResponse)return admin
  if(matchesBackup(admin.user))return localJson('Access denied.',403)
  const actor='staff-'+createHash('sha256').update(admin.userId).digest('hex').slice(0,16)
  return localStaffResponse(request,actor)
}

export const GET=review
export const POST=review
