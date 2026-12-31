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
