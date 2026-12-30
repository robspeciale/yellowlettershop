import { NextResponse } from 'next/server'
import { serviceResult } from '@/lib/admin/dashboard-contract'
import { invalidRead, withStaffHistory } from '@/lib/admin/history-access'

export const GET = withStaffHistory(async (_request, url) => {
  if (url.search) return invalidRead()
  // The staff guard already read this viewer's profile. No provider probes.
  return NextResponse.json(serviceResult.parse({
    data: {
      checkedAt: new Date().toISOString(),
      services: [
        { name: 'Supabase', status: 'checked' },
        { name: 'Stripe', status: 'unchecked' },
        { name: 'AccuZIP', status: 'unchecked' },
      ],
    },
  }))
})
