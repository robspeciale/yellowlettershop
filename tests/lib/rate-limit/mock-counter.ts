import type { TransferLimits } from '@/lib/rate-limit/private-transfer'

// Fictional windows with no application settings or network connections.
export function counters(max = 1000) {
  const entries = new Map<string, number>()
  const limits: TransferLimits = {
    maximum: { upload: max, read: max, permit: max, verify: max }, seconds: 60, timeoutMs: 5000,
    increment: async key => {
      const count = (entries.get(key) ?? 0) + 1
      entries.set(key, count)
      return count
    },
  }
  return { entries, limits }
}
