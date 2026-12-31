import type { createClient } from '@/utils/supabase/client'
import type { CampaignRecord, MailingListRecord } from '@/types/supabase'
import { v4 as uuidv4 } from 'uuid'
import type {
  CampaignDependency, CampaignExecution, RecurringCampaignConfig, SplitCampaignConfig,
} from './enhanced-campaign-types'

/** Internal queries and scheduling operations share the service's authenticated client. */
export class EnhancedCampaignOperations {
  constructor(private readonly supabase: ReturnType<typeof createClient>) {}

  async validateDependencies(dependencies: CampaignDependency[]): Promise<void> {
    const { data: { user } } = await this.supabase.auth.getUser()
    if (!user) throw new Error('User not authenticated')

    for (const dep of dependencies) {
      const { data: campaign } = await this.supabase
        .from('campaigns')
        .select('id')
        .eq('id', dep.dependsOnCampaignId)
        .eq('user_id', user.id)
        .single()

      if (!campaign) {
        throw new Error(`Dependency campaign ${dep.dependsOnCampaignId} not found`)
      }
    }
  }

  async getRecordsForCampaign(
    mailingListIds: string[],
    recordIds?: string[]
  ): Promise<MailingListRecord[]> {
    const { data: { user } } = await this.supabase.auth.getUser()
    if (!user) throw new Error('User not authenticated')

    if (recordIds && recordIds.length > 0) {
      // Get specific records
      const { data: records } = await this.supabase
        .from('mailing_list_records')
        .select('*')
        .in('id', recordIds)
        .eq('user_id', user.id)

      return records || []
    } else {
      // Get all records from specified mailing lists
      const { data: records } = await this.supabase
        .from('mailing_list_records')
        .select('*')
        .in('mailing_list_id', mailingListIds)
        .eq('user_id', user.id)

      return records || []
    }
  }

  async createSplitExecutions(
    campaignId: string,
    splitConfig: SplitCampaignConfig,
    totalRecords: number
  ): Promise<void> {
    const recordsPerSplit = splitConfig.splitSize || Math.ceil(totalRecords / splitConfig.splitCount)
    const currentDate = new Date(splitConfig.startDate)

    for (let i = 1; i <= splitConfig.splitCount; i++) {
      await this.createCampaignExecution(
        campaignId,
        i,
        currentDate.toISOString(),
        Math.min(recordsPerSplit, totalRecords - (i - 1) * recordsPerSplit)
      )

      // Calculate next execution date
      if (i < splitConfig.splitCount) {
        if (splitConfig.interval === 'days') {
          currentDate.setDate(currentDate.getDate() + splitConfig.intervalCount)
        } else if (splitConfig.interval === 'weeks') {
          currentDate.setDate(currentDate.getDate() + (splitConfig.intervalCount * 7))
        } else if (splitConfig.interval === 'months') {
          currentDate.setMonth(currentDate.getMonth() + splitConfig.intervalCount)
        }
      }
    }
  }

  async scheduleRecurringExecutions(
    campaignId: string,
    recurringConfig: RecurringCampaignConfig
  ): Promise<void> {
    // This would create scheduled executions based on recurring configuration
    // Implementation would depend on job scheduling system (e.g., cron jobs, queue system)
    console.log(`Scheduling recurring executions for campaign ${campaignId}`, recurringConfig)
  }

  async createCampaignExecution(
    campaignId: string,
    executionNumber: number,
    scheduledDate: string,
    recordCount?: number
  ): Promise<CampaignExecution> {
    const { data: { user } } = await this.supabase.auth.getUser()
    if (!user) throw new Error('User not authenticated')

    const executionData = {
      id: uuidv4(),
      campaign_id: campaignId,
      user_id: user.id,
      execution_number: executionNumber,
      status: 'scheduled' as const,
      scheduled_date: scheduledDate,
      record_count: recordCount || 0,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }

    const { data: execution, error } = await this.supabase
      .from('campaign_executions')
      .insert(executionData)
      .select()
      .single()

    if (error) throw error
    return execution
  }

  async checkDependencies(campaignId: string): Promise<boolean> {
    const { data: campaign } = await this.supabase
      .from('campaigns')
      .select('dependencies')
      .eq('id', campaignId)
      .single()

    if (!campaign?.dependencies || campaign.dependencies.length === 0) {
      return true
    }

    for (const dep of campaign.dependencies) {
      const dependencyMet = await this.checkSingleDependency(dep)
      if (!dependencyMet) {
        return false
      }
    }

    return true
  }

  private async checkSingleDependency(dependency: CampaignDependency): Promise<boolean> {
    const { data: dependentCampaign } = await this.supabase
      .from('campaigns')
      .select('status')
      .eq('id', dependency.dependsOnCampaignId)
      .single()

    if (!dependentCampaign) return false

    switch (dependency.dependencyType) {
      case 'completion':
        return dependentCampaign.status === 'completed'
      
      case 'delay':
        // Check if enough time has passed since dependent campaign completion
        // Implementation would check completion date + delay days
        return true // Placeholder
      
      case 'response_rate':
        // Check if dependent campaign achieved minimum response rate
        // Implementation would calculate actual response rate
        return true // Placeholder
      
      default:
        return false
    }
  }

  async getExecutionRecords(
    campaignId: string,
    execution: CampaignExecution
  ): Promise<CampaignRecord[]> {
    // Get records for this specific execution
    // For split campaigns, this would return the subset of records for this execution
    const { data: campaignRecords } = await this.supabase
      .from('campaign_records')
      .select(`
        *,
        mailing_list_records (*)
      `)
      .eq('campaign_id', campaignId)
      .eq('status', 'pending')
      .limit(execution.recordCount || 1000)

    return campaignRecords || []
  }

  async processCampaignRecords(
    campaignId: string,
    records: Pick<CampaignRecord, 'id'>[],
    execution: CampaignExecution
  ): Promise<void> {
    // Process records through print/fulfillment vendors
    // This would integrate with vendor management system
    console.log(`Processing ${records.length} records for campaign ${campaignId}, execution ${execution.executionNumber}`)
    
    // Update campaign records status
    const recordIds = records.map(r => r.id)
    if (recordIds.length > 0) {
      await this.supabase
        .from('campaign_records')
        .update({
          status: 'sent',
          sent_date: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .in('id', recordIds)
    }
  }

  async updateCampaignStatusIfComplete(campaignId: string): Promise<void> {
    // Check if all executions are complete
    const { data: executions } = await this.supabase
      .from('campaign_executions')
      .select('status')
      .eq('campaign_id', campaignId)

    if (executions && executions.every(e => ['completed', 'failed', 'cancelled'].includes(e.status))) {
      await this.supabase
        .from('campaigns')
        .update({
          status: 'completed',
          updated_at: new Date().toISOString()
        })
        .eq('id', campaignId)
    }
  }
}
