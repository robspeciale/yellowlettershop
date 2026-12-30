import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/admin/require-admin'
import { matchesBackup } from '@/lib/fulfillment/pilot-contact'
import { batchTimelineResponse } from '@/lib/reconciliation/batch-timeline'
import { readBatchTimeline } from '@/lib/reconciliation/batch-timeline-source'
import { failure, localApp, localGuard } from '@/lib/reconciliation/http'

export const runtime='nodejs'
export const dynamic='force-dynamic'
const email=z.string().trim().email()
const headers={'Cache-Control':'private, no-store'}

export async function GET(request:NextRequest) {
  if(request.method!=='GET') return failure(405,'Unsupported operation.')
  const denied=localGuard(request)
  if(denied) return denied
  if(!localApp(request.headers)) return failure(404,'Unavailable.')
  const probe=request.headers.get('x-yls-access-only')
  if(probe!==null && probe!=='1') return failure(400,'Invalid access check.')
  try {
    const staff=await requireAdmin(request)
    if(staff instanceof NextResponse) {
      staff.headers.set('Cache-Control',headers['Cache-Control'])
      return staff
    }
    if(!['admin','super_admin'].includes(staff.role) || !staff.userId || staff.userId!==staff.user.id ||
        staff.user.is_anonymous || !email.safeParse(staff.user.email).success ||
        !email.safeParse(process.env.YLS_PILOT_BACKUP_EMAIL).success || matchesBackup(staff.user)) {
      return failure(403,'Access denied.')
    }
    if(probe==='1') return new Response(null,{status:204,headers})
    const data=batchTimelineResponse().parse({timeline:readBatchTimeline()})
    return Response.json(data,{headers})
  } catch {
    return failure(503,'Batch history unavailable.')
  }
}
