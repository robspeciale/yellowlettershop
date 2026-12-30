import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@/utils/supabase/server'
import { withAuth } from '@/lib/auth/middleware'
import { listChangeHold } from './list-recovery'

export function privateListResponse(body: object, status: number) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

// Respond identically for all targets. Never parse recipient data, check for
// a particular list, reserve a queue slot or start a job for a paused action.
const paused = withAuth(async () => privateListResponse(listChangeHold, 503))

export async function rejectListChange(request: NextRequest) {
  const response = await paused(request, undefined)
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}

export async function callerTables(request: NextRequest) {
  // withAuth has verified exactly one credential. Do not let a separate
  // browser cookie take over a request made with an explicit token.
  const header = request.headers.get('authorization')
  return header === null
    ? await createServerClient()
    : createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
        accessToken: async () => header.replace(/^Bearer +/i, ''),
      })
}
