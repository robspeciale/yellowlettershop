import { z } from 'zod'
import { evaluateRateLimit, positiveCounter, rateLimitKey } from './policy'

export type TransferAction = 'upload' | 'permit' | 'read' | 'verify'
type Counter = (key: string, windowSeconds: number, signal: AbortSignal) => Promise<unknown>
export type TransferLimits = Readonly<{
  increment: Counter
  maximum: Readonly<Record<TransferAction, number>>
  seconds: number
  timeoutMs: number
}>

const id = z.string().uuid()
const scopes = {
  upload: 'yls:original:upload', permit: 'yls:original:permit',
  read: 'yls:original:read', verify: 'yls:original:verify',
} as const

// The server supplies the counter and policy. Withhold access when a
// shared count is uncertain. A lost reply may already have used a slot.
export async function transferSlot(
  limits: TransferLimits | undefined, owner: string, action: TransferAction, signal: AbortSignal,
): Promise<'allowed' | 'exhausted' | 'unavailable'> {
  if (!limits || signal.aborted || !id.safeParse(owner).success || !Object.hasOwn(scopes, action)) {
    return 'unavailable'
  }
  const { increment, maximum, seconds, timeoutMs } = limits
  const max = maximum?.[action]
  if (!positiveCounter(max) || !positiveCounter(seconds) || seconds > 86400 ||
      !positiveCounter(timeoutMs) || timeoutMs > 30000 || typeof increment !== 'function') return 'unavailable'
  const key = rateLimitKey(scopes[action], owner.toLowerCase())
  const attempt = new AbortController()
  let cancel: (() => void) | undefined
  const stop = () => {
    attempt.abort()
    cancel?.()
  }
  const until = performance.now() + timeoutMs
  let timer: ReturnType<typeof setTimeout> | undefined
  signal.addEventListener('abort', stop, { once: true })
  try {
    const stopped = new Promise<null>(resolve => {
      cancel = () => resolve(null)
      timer = setTimeout(stop, timeoutMs)
    })
    if (signal.aborted) return 'unavailable'
    const count = await Promise.race([increment(key, seconds, attempt.signal), stopped])
    if (signal.aborted || attempt.signal.aborted || performance.now() >= until || !positiveCounter(count)) {
      return 'unavailable'
    }
    return evaluateRateLimit(count, max).allowed ? 'allowed' : 'exhausted'
  } catch {
    return 'unavailable'
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
  }
}
