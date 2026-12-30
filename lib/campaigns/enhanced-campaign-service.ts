import type { Campaign } from '@/types/supabase'
import { campaignUnavailable } from '@/lib/orders/paused-actions'

export interface CreateCampaignRequest {
  name: string
  description?: string
  contactCardId: string
  designId?: string
  mailingListIds: string[]
  recordIds?: string[]
  splitConfig?: SplitCampaignConfig
  recurringConfig?: RecurringCampaignConfig
  dependencies?: CampaignDependency[]
  scheduledDate?: string
  notes?: string
}

export interface SplitCampaignConfig {
  enabled: boolean
  splitCount: number
  splitSize?: number
  interval: 'days' | 'weeks' | 'months'
  intervalCount: number
  startDate: string
}

export interface RecurringCampaignConfig {
  enabled: boolean
  frequency: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly'
  interval: number
  endDate?: string
  maxOccurrences?: number
  allowDesignChanges: boolean
}

export interface CampaignDependency {
  dependsOnCampaignId: string
  dependencyType: 'completion' | 'delay' | 'response_rate'
  condition?: {
    delayDays?: number
    minimumResponseRate?: number
  }
}

export interface CampaignExecution {
  id: string
  campaignId: string
  executionNumber: number
  status: 'scheduled' | 'processing' | 'sent' | 'completed' | 'failed' | 'cancelled'
  scheduledDate: string
  executedDate?: string
  recordCount: number
  designId?: string
  notes?: string
}

// These legacy signatures are still referenced by the campaign hook. This
// service cannot verify an execution or change it. Past orders and linked
// campaigns remain readable through their own authenticated history views.
export class EnhancedCampaignService {
  async createCampaign(request: CreateCampaignRequest): Promise<Campaign> {
    void request
    throw new Error(campaignUnavailable)
  }

  async updateCampaign(campaignId: string, updates: Partial<CreateCampaignRequest>): Promise<Campaign> {
    void campaignId
    void updates
    throw new Error(campaignUnavailable)
  }

  async executeCampaign(campaignId: string, executionId?: string): Promise<void> {
    void campaignId
    void executionId
    throw new Error(campaignUnavailable)
  }

  async getCampaignExecutions(campaignId: string): Promise<CampaignExecution[]> {
    void campaignId
    throw new Error(campaignUnavailable)
  }

  async cancelExecution(executionId: string): Promise<void> {
    void executionId
    throw new Error(campaignUnavailable)
  }
}
