import { NextRequest } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { page, reports } from '@/lib/bulk-operations/reports'
import { callerTables, privateListResponse } from '@/lib/mailing-lists/paused-routes'

export { rejectListChange as POST } from '@/lib/mailing-lists/paused-routes'

const list = withAuth(async (request, { userId }) => {
  const params = new URL(request.url).searchParams
  const parsed = page.safeParse(Object.fromEntries(params))
  if (!parsed.success || [...params.keys()].some(k => params.getAll(k).length !== 1)) {
    return privateListResponse({ error: 'Check the job filters.' }, 400)
  }
  try {
    const operations = await reports({ owner: userId, db: await callerTables(request) }, parsed.data)
    return privateListResponse({ operations }, 200)
  } catch {
    return privateListResponse({ error: 'Job history is unavailable.' }, 503)
  }
})

export async function GET(request: NextRequest) {
  const response = await list(request, undefined)
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}
