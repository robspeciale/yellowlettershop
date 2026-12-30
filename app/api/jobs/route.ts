import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { withAuth } from '@/lib/auth/middleware'
import { privateListResponse } from '@/lib/mailing-lists/paused-routes'
import { getUserJobs, JobAccessEnded } from '@/lib/jobs/job-queue'
import { isJobType } from '@/lib/jobs/job-mappers'
import { deferredJob } from '@/lib/jobs/deferred-jobs'

const submission = z.object({ type: z.string().refine(isJobType) })

const reject = withAuth(async request => {
  const parsed = submission.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return privateListResponse({ error: 'A valid job type is required.' }, 400)
  return privateListResponse(deferredJob(parsed.data.type), 503)
})

const history = withAuth(async (request, { userId }) => {
  try {
    const jobs = await getUserJobs({ request, owner: userId })
    return privateListResponse({ jobs }, 200)
  } catch (error) {
    if (error instanceof JobAccessEnded) return privateListResponse({ error: 'Authentication required' }, 401)
    return privateListResponse({ error: 'Job history unavailable.' }, 503)
  }
})

function endpoint(handler: typeof history) {
  return async (request: NextRequest) => {
    const response = await handler(request, undefined)
    response.headers.set('Cache-Control', 'private, no-store')
    return response
  }
}

export const POST = endpoint(reject)
export const GET = endpoint(history)
