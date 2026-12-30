import { NextResponse, type NextRequest } from 'next/server'
import { withAuth, type AuthenticatedRequest } from '@/lib/auth/middleware'
import { historyHeaders, noCache } from './history-page'

// Pin the optional wizard viewer to the authenticated account. Include
// authentication failures and interruptions in the no-store rule.
export function privateOrderRequest<T = unknown>(
  handler: (request: NextRequest, user: AuthenticatedRequest, context: T) => Promise<NextResponse>,
) {
  const run = withAuth<T>(async (request, user, context) => {
    const headers = historyHeaders(request, user.userId)
    if (!headers || request.signal.aborted) {
      return NextResponse.json({ error: 'Open this mailing again.' }, { status: 409 })
    }
    const response = await handler(request, user, context)
    if (request.signal.aborted) return NextResponse.json({ error: 'Review interrupted.' }, { status: 409 })
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value)
    return response
  })
  return async (request: NextRequest, context: T) => {
    const response = await run(request, context)
    response.headers.set('Cache-Control', noCache['Cache-Control'])
    return response
  }
}
