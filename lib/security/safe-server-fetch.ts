import { lookup } from 'node:dns/promises'
import { isBlockedIpAddress, isSafeOutboundUrl } from './safe-fetch-url'

type Resolver = (host: string) => Promise<Array<{ address: string }>>

const defaultResolver: Resolver = (host) => lookup(host, { all: true, verbatim: true })

/** True when every address the hostname resolves to is public. */
export async function resolvesToPublicAddress(raw: string, resolve: Resolver = defaultResolver): Promise<boolean> {
  if (!isSafeOutboundUrl(raw)) return false
  const host = new URL(raw).hostname.replace(/^\[|\]$/g, '')
  try {
    const addrs = await resolve(host)
    return addrs.length > 0 && addrs.every((a) => !isBlockedIpAddress(a.address))
  } catch {
    return false
  }
}

/**
 * Server-side fetch for user-supplied URLs. Refuses private/metadata targets
 * (by literal and by DNS), and does not follow redirects, so a public URL that
 * 30x's to 169.254.169.254 cannot be used to reach internal services.
 * Returns null when the URL is refused or the response is a redirect.
 */
export async function safeServerFetch(
  raw: string,
  init: RequestInit = {},
  resolve: Resolver = defaultResolver
): Promise<Response | null> {
  if (!(await resolvesToPublicAddress(raw, resolve))) return null
  const res = await fetch(raw, { ...init, redirect: 'manual' })
  if (res.status >= 300 && res.status < 400) return null
  if (res.type === 'opaqueredirect') return null
  return res
}
