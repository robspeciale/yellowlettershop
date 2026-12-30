import { NextRequest } from 'next/server'
import { z } from 'zod'
import { withAuth } from '@/lib/auth/middleware'
import { privateListResponse, callerTables } from '@/lib/mailing-lists/paused-routes'
import { getListVersionHistory } from '@/lib/mailing-lists/verified-list-history'
import { historyHold } from '@/lib/mailing-lists/list-recovery'

const selection = z.array(z.string().uuid()).length(1)

const read = withAuth(async (request, { userId }) => {
  const selected = selection.safeParse(new URL(request.url).searchParams.getAll('listId'))
  if (!selected.success) return privateListResponse({ error: 'Choose one list.' }, 400)

  try {
    const db = await callerTables(request)
    const versions = await getListVersionHistory(selected.data[0], { db, owner: userId, signal: request.signal })
    return privateListResponse({ success: true, versions, canRestore: false }, 200)
  } catch {
    return privateListResponse(historyHold, 503)
  }
})

export async function GET(request: NextRequest) {
  const response = await read(request, undefined)
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}
