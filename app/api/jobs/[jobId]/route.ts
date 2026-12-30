import type { NextRequest } from 'next/server'
import { withAuth } from '@/lib/auth/middleware'
import { privateListResponse } from '@/lib/mailing-lists/paused-routes'
import { cancelJob, getJob, JobAccessEnded } from '@/lib/jobs/job-queue'
import { jobId } from '@/lib/jobs/job-mappers'

type Context = { params: Promise<{ jobId: string }> }

function endpoint(cancel: boolean) {
  const handler = withAuth<Context>(async (request, { userId }, context) => {
    if (cancel && request.method !== 'DELETE') return privateListResponse({ error: 'Use DELETE.' }, 405)
    const id = jobId.safeParse((await context.params).jobId)
    if (!id.success) return privateListResponse({ error: 'Choose a job.' }, 400)
    try {
      const scope = { request, owner: userId }
      const job = cancel ? await cancelJob(id.data, scope) : await getJob(id.data, scope)
      if (!job) return privateListResponse({ error: 'Job unavailable.' }, 404)
      return privateListResponse({ job }, 200)
    } catch (error) {
      if (error instanceof JobAccessEnded) return privateListResponse({ error: 'Authentication required' }, 401)
      return cancel
        ? privateListResponse({ error: 'We could not confirm cancellation. Check the saved job.' }, 409)
        : privateListResponse({ error: 'Job unavailable.' }, 503)
    }
  })
  return async (request: NextRequest, context: Context) => {
    const response = await handler(request, context)
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }
}

export const GET = endpoint(false)
export const DELETE = endpoint(true)
