import { createRecordingSupabase, type QueryPlan, type QueryOperation } from './checkout-fakes'
import { loadIsolatedRoute } from './isolated-route'

type OperationsModule = typeof import('../../lib/campaigns/enhanced-campaign-operations')
type ServiceModule = typeof import('../../lib/campaigns/enhanced-campaign-service')
export const CAMPAIGN_NOW = '2026-08-20T12:00:00.000Z'
export const campaignOperation = (method: string, ...args: unknown[]): QueryOperation => ({ method, args })
export const campaignQuery = (table: string, operations: QueryOperation[], data: unknown,
  error: { message: string } | null = null): QueryPlan => ({ table, operations, result: { data, error } })

export function campaignFixture(plans: QueryPlan[] = [], userId: string | null = 'fake-user') {
  const database = createRecordingSupabase(plans)
  const client = {
    ...database.client,
    auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null } }) },
  }
  const events: unknown[][] = []
  let nextId = 0
  const uuid = { v4: () => `generated-${++nextId}` }
  const { EnhancedCampaignOperations } = loadIsolatedRoute<OperationsModule>(
    'lib/campaigns/enhanced-campaign-operations.ts', { uuid }, { now: Date.parse(CAMPAIGN_NOW) },
  )
  const { EnhancedCampaignService } = loadIsolatedRoute<ServiceModule>(
    'lib/campaigns/enhanced-campaign-service.ts', {
      '@/utils/supabase/client': { createClient: () => client },
      '@/lib/version-history/change-tracker': { recordChange: async (...args: unknown[]) => { events.push(args) } },
      './enhanced-campaign-operations': { EnhancedCampaignOperations }, uuid,
    }, { now: Date.parse(CAMPAIGN_NOW) },
  )
  return {
    ...database, events, service: new EnhancedCampaignService(),
    operations: new EnhancedCampaignOperations(client as unknown as ConstructorParameters<typeof EnhancedCampaignOperations>[0]),
  }
}
