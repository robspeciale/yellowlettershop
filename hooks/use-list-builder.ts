import { ListBuilderService } from '@/lib/list-builder/list-builder-service'
import { sourcingMessage } from '@/lib/list-builder/unavailable'

export type {
  ListBuilderEstimate, ListBuilderResult, ListBuilderUsageStats,
} from '@/lib/list-builder/list-builder-service'

// No criteria, prior estimate, customer identity or provider client is retained.
const offline = new ListBuilderService()
const clearEstimate = () => undefined

export function useListBuilder() {
  return {
    estimate: null,
    error: sourcingMessage,
    isEstimating: false,
    isBuilding: false,
    estimateList: offline.estimateListBuild,
    buildList: offline.buildList,
    getUsageStats: offline.getUsageStats,
    clearEstimate,
  }
}
