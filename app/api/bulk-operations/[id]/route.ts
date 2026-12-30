import { NextRequest } from 'next/server'
import { z } from 'zod'
import { withAuth } from '@/lib/auth/middleware'
import { cancelPending, report } from '@/lib/bulk-operations/reports'
import { callerTables, privateListResponse } from '@/lib/mailing-lists/paused-routes'

export { rejectListChange as DELETE } from '@/lib/mailing-lists/paused-routes'

type Context = { params: Promise<{ id: string }> }
const cancel = z.object({ action: z.literal('cancel') }).strict()

const access = (cancelling: boolean) => withAuth<Context>(async (request, { userId }, context) => {
  const id = z.string().uuid().safeParse((await context.params).id)
  if (!id.success) return privateListResponse({ error: 'Choose a job.' }, 400)
  if (cancelling && request.method !== 'PATCH') return privateListResponse({ error: 'Use PATCH.' }, 405)
  if (cancelling && !cancel.safeParse(await request.json().catch(() => null)).success) {
    return privateListResponse({ error: 'Only pending jobs can be cancelled.' }, 400)
  }
  try {
    const scope = { owner: userId, db: await callerTables(request) }
    const operation = cancelling ? await cancelPending(scope, id.data) : await report(scope, id.data)
    if (!operation) return privateListResponse({ error: 'Job unavailable.' }, 404)
    return privateListResponse({ operation }, 200)
  } catch {
    return cancelling
      ? privateListResponse({ error: 'We could not confirm cancellation. Check the saved job.' }, 409)
      : privateListResponse({ error: 'Job unavailable.' }, 503)
  }
})

function job(cancelling: boolean) {
  const handler = access(cancelling)
  return async (request: NextRequest, context: Context) => {
    const response = await handler(request, context)
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }
}

export const GET = job(false)
export const PATCH = job(true)
