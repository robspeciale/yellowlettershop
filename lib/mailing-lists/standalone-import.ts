import { NextResponse } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { importUnavailable } from '@/lib/jobs/deferred-jobs'

// These routes cannot establish ownership or verify saved counts. Order uploads
// use /api/orders/upload-list and must continue through its own checks.
export const rejectStandaloneImport = withAuth(async () =>
  NextResponse.json(importUnavailable, {
    status: 503,
    headers: { 'Cache-Control': 'private, no-store' },
  })
)
