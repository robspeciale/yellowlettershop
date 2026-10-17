import { NextResponse } from 'next/server'
import { checkRateLimit } from '@/lib/rate-limit'
import type { RateLimitFailureMode } from '@/lib/rate-limit/policy'
import { clientIp, rateLimitIdentifier } from '@/lib/security/client-ip'

export { clientIp, rateLimitIdentifier }

export interface RateLimitOptions {
  /** Bucket key. Pass the session user id on authed routes; defaults to client IP. */
  identifier?: string | null
  failureMode?: RateLimitFailureMode
}

export async function rateLimitResponse(
  scope: string,
  request: Request,
  maxRequests: number,
  windowSeconds: number,
  options: RateLimitOptions = {}
): Promise<NextResponse | null> {
  const identifier = options.identifier ?? rateLimitIdentifier(request)
  const decision = await checkRateLimit(scope, identifier, maxRequests, windowSeconds, options.failureMode)
  if (decision.allowed) return null
  return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 })
}
