export function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) return forwarded.split(',')[0]?.trim() || 'unknown'
  return request.headers.get('x-real-ip') || 'unknown'
}

/**
 * Rate-limit bucket key. Authed routes key by user, not IP: customers behind
 * one office/NAT IP must not throttle each other, and a spoofed
 * X-Forwarded-For must not mint a fresh bucket.
 */
export function rateLimitIdentifier(request: Request, userId?: string | null): string {
  return userId ? `user:${userId}` : `ip:${clientIp(request)}`
}
