import type { ListCriteria } from '@/types/list-builder'
import { sourcingMessage } from '@/lib/list-builder/unavailable'

// Keep criteria editable in existing callers. No timer, stale result, or fallback quote.
export const useListEstimate: (
  criteria: ListCriteria,
  options?: { debounceMs?: number; enableRealTimeAPI?: boolean }
) => {
  recordCount: null; cost: null; loading: false; error: string; refreshEstimate: () => Promise<void>
} = () => {
  return {
    recordCount: null,
    cost: null,
    loading: false,
    error: sourcingMessage,
    refreshEstimate: async () => undefined,
  }
}
