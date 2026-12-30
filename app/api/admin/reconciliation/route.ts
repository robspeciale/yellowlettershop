import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/admin/require-admin'
import { matchesBackup } from '@/lib/fulfillment/pilot-contact'
import { failure, localApp, localGuard, staffResponse } from '@/lib/reconciliation/http'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function handle(request:NextRequest) {
  const denied = localGuard(request)
  if (denied) return denied
  if (!localApp(request.headers)) return failure(404,'Unavailable.')
  let admin
  try {
    admin = await requireAdmin(request)
  } catch {
    return failure(503,'Cannot verify staff access.')
  }
  if (admin instanceof NextResponse) {
    admin.headers.set('Cache-Control','private, no-store')
    return admin
  }
  if (matchesBackup(admin.user)) return failure(403,'Access denied.')
  const actor = 'staff-' + createHash('sha256').update(admin.userId).digest('hex').slice(0,16)
  return staffResponse(request,actor)
}

export const GET = handle
export const POST = handle
