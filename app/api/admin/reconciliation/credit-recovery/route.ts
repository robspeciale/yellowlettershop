import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { requireAdmin } from '@/lib/admin/require-admin'
import { matchesBackup } from '@/lib/fulfillment/pilot-contact'
import { redstoneTimelineResponse, timelineResponse } from '@/lib/reconciliation/credit-timeline'
import { readCreditTimeline } from '@/lib/reconciliation/credit-timeline-source'
import { readRedstoneTimeline } from '@/lib/reconciliation/redstone-timeline-source'
import { failure, localApp, localGuard } from '@/lib/reconciliation/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const email = z.string().trim().email()

export async function GET(request:NextRequest) {
  if (request.method!=='GET') return failure(405,'Unsupported operation.')
  const denied = localGuard(request)
  if (denied) return denied
  if (!localApp(request.headers)) return failure(404,'Unavailable.')
  const supplier=z.enum(['accuzip','redstone']).safeParse(request.headers.get('x-yls-credit-supplier')??'accuzip')
  if (!supplier.success) return failure(400,'Unknown supplier.')
  try {
    const staff = await requireAdmin(request)
    if (staff instanceof NextResponse) {
      staff.headers.set('Cache-Control','private, no-store')
      return staff
    }
    if (!['admin','super_admin'].includes(staff.role) || !staff.userId || staff.user.is_anonymous ||
        !email.safeParse(staff.user.email).success || !email.safeParse(process.env.YLS_PILOT_BACKUP_EMAIL).success ||
        matchesBackup(staff.user)) return failure(403,'Access denied.')
    // Revalidate the visible panel without reading or resending any recovery records.
    if (request.headers.get('x-yls-access-only')==='1') {
      return new Response(null,{status:204,headers:{'Cache-Control':'private, no-store'}})
    }
    const result = supplier.data==='redstone'
      ? redstoneTimelineResponse.parse({timeline:readRedstoneTimeline()})
      : timelineResponse.parse({timeline:readCreditTimeline()})
    return Response.json(result,{headers:{'Cache-Control':'private, no-store'}})
  } catch {
    return failure(503,'Credit history unavailable.')
  }
}
