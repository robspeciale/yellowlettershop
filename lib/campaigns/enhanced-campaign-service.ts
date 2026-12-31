import { createClient } from '@/utils/supabase/client'
import type { Campaign } from '@/types/supabase'
import { recordChange } from '@/lib/version-history/change-tracker'
import { v4 as uuidv4 } from 'uuid'
import { EnhancedCampaignOperations } from './enhanced-campaign-operations'
import type { CampaignExecution, CreateCampaignRequest } from './enhanced-campaign-types'
export type {
  CreateCampaignRequest, SplitCampaignConfig, RecurringCampaignConfig,
  CampaignDependency, CampaignExecution,
} from './enhanced-campaign-types'

/**
 * Enhanced service for managing campaigns with split, recurring, and dependency features
 */
export class EnhancedCampaignService {
  private supabase = createClient()
  private operations = new EnhancedCampaignOperations(this.supabase)

  /**
   * Creates a new campaign with advanced features
   */
  async createCampaign(request: CreateCampaignRequest): Promise<Campaign> {
    const { data: { user } } = await this.supabase.auth.getUser()
    if (!user) throw new Error('User not authenticated')

    const batchId = uuidv4()

    try {
      // Validate dependencies
      if (request.dependencies && request.dependencies.length > 0) {
        await this.operations.validateDependencies(request.dependencies)
      }

      // Create main campaign
      const campaignData = {
        id: uuidv4(),
        user_id: user.id,
        name: request.name,
        description: request.description,
        contact_card_id: request.contactCardId,
        design_id: request.designId,
        status: 'draft' as const,
        split_config: request.splitConfig,
        recurring_config: request.recurringConfig,
        dependencies: request.dependencies,
        scheduled_date: request.scheduledDate,
        notes: request.notes,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }

      const { data: campaign, error: campaignError } = await this.supabase
        .from('campaigns')
        .insert(campaignData)
        .select()
        .single()

      if (campaignError) throw campaignError

      // Create campaign records
      const recordsToAdd = await this.operations.getRecordsForCampaign(
        request.mailingListIds,
        request.recordIds
      )

      if (recordsToAdd.length > 0) {
        const campaignRecords = recordsToAdd.map(record => ({
          id: uuidv4(),
          campaign_id: campaign.id,
          mailing_list_record_id: record.id,
          user_id: user.id,
          status: 'pending' as const,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }))

        const { error: recordsError } = await this.supabase
          .from('campaign_records')
          .insert(campaignRecords)

        if (recordsError) throw recordsError

        // Update campaign record count
        await this.supabase
          .from('campaigns')
          .update({ 
            record_count: recordsToAdd.length,
            updated_at: new Date().toISOString()
          })
          .eq('id', campaign.id)
      }

      // Create split executions if configured
      if (request.splitConfig?.enabled) {
        await this.operations.createSplitExecutions(campaign.id, request.splitConfig, recordsToAdd.length)
      }

      // Schedule recurring executions if configured
      if (request.recurringConfig?.enabled) {
        await this.operations.scheduleRecurringExecutions(campaign.id, request.recurringConfig)
      }

      // Record campaign creation
      await recordChange('campaign', campaign.id, 'create', {
        batchId,
        newValue: campaign,
        description: `Created campaign "${request.name}"`
      })

      return { ...campaign, record_count: recordsToAdd.length }

    } catch (error) {
      console.error('Campaign creation error:', error)
      throw error
    }
  }

  /**
   * Updates campaign configuration
   */
  async updateCampaign(
    campaignId: string,
    updates: Partial<CreateCampaignRequest>
  ): Promise<Campaign> {
    const { data: { user } } = await this.supabase.auth.getUser()
    if (!user) throw new Error('User not authenticated')

    // Get current campaign
    const { data: currentCampaign } = await this.supabase
      .from('campaigns')
      .select('*')
      .eq('id', campaignId)
      .eq('user_id', user.id)
      .single()

    if (!currentCampaign) {
      throw new Error('Campaign not found')
    }

    // Validate dependencies if updated
    if (updates.dependencies) {
      await this.operations.validateDependencies(updates.dependencies)
    }

    const updateData = {
      ...updates,
      updated_at: new Date().toISOString()
    }

    const { data: campaign, error } = await this.supabase
      .from('campaigns')
      .update(updateData)
      .eq('id', campaignId)
      .eq('user_id', user.id)
      .select()
      .single()

    if (error) throw error

    // Record changes
    for (const [field, newValue] of Object.entries(updates)) {
      if (currentCampaign[field] !== newValue) {
        await recordChange('campaign', campaignId, 'update', {
          fieldName: field,
          oldValue: currentCampaign[field],
          newValue,
          description: `Updated campaign ${field}`
        })
      }
    }

    return campaign
  }

  /**
   * Executes a campaign or campaign split
   */
  async executeCampaign(campaignId: string, executionId?: string): Promise<void> {
    const { data: { user } } = await this.supabase.auth.getUser()
    if (!user) throw new Error('User not authenticated')

    // Get campaign details
    const { data: campaign } = await this.supabase
      .from('campaigns')
      .select('*')
      .eq('id', campaignId)
      .eq('user_id', user.id)
      .single()

    if (!campaign) {
      throw new Error('Campaign not found')
    }

    // Check dependencies
    const canExecute = await this.operations.checkDependencies(campaignId)
    if (!canExecute) {
      throw new Error('Campaign dependencies not met')
    }

    // Get execution details
    let execution: CampaignExecution
    if (executionId) {
      const { data: existingExecution } = await this.supabase
        .from('campaign_executions')
        .select('*')
        .eq('id', executionId)
        .single()

      if (!existingExecution) {
        throw new Error('Campaign execution not found')
      }
      execution = existingExecution
    } else {
      // Create new execution for immediate run
      execution = await this.operations.createCampaignExecution(campaignId, 1, new Date().toISOString())
    }

    // Update execution status
    await this.supabase
      .from('campaign_executions')
      .update({
        status: 'processing',
        executed_date: new Date().toISOString(),
        updated_at: new Date().toISOString()
      })
      .eq('id', execution.id)

    try {
      // Get records for this execution
      const records = await this.operations.getExecutionRecords(campaignId, execution)

      // Process campaign (integrate with print/fulfillment vendors)
      await this.operations.processCampaignRecords(campaignId, records, execution)

      // Update execution status to completed
      await this.supabase
        .from('campaign_executions')
        .update({
          status: 'completed',
          updated_at: new Date().toISOString()
        })
        .eq('id', execution.id)

      // Update campaign status if all executions complete
      await this.operations.updateCampaignStatusIfComplete(campaignId)

      // Record execution
      await recordChange('campaign_execution', execution.id, 'update', {
        fieldName: 'status',
        newValue: 'completed',
        description: `Completed campaign execution ${execution.executionNumber}`
      })

    } catch (error) {
      // Update execution status to failed
      await this.supabase
        .from('campaign_executions')
        .update({
          status: 'failed',
          updated_at: new Date().toISOString()
        })
        .eq('id', execution.id)

      throw error
    }
  }

  /**
   * Gets campaign execution history
   */
  async getCampaignExecutions(campaignId: string): Promise<CampaignExecution[]> {
    const { data: { user } } = await this.supabase.auth.getUser()
    if (!user) throw new Error('User not authenticated')

    const { data: executions, error } = await this.supabase
      .from('campaign_executions')
      .select('*')
      .eq('campaign_id', campaignId)
      .eq('user_id', user.id)
      .order('execution_number', { ascending: true })

    if (error) throw error
    return executions || []
  }

  /**
   * Cancels a scheduled campaign execution
   */
  async cancelExecution(executionId: string): Promise<void> {
    const { data: { user } } = await this.supabase.auth.getUser()
    if (!user) throw new Error('User not authenticated')

    const { error } = await this.supabase
      .from('campaign_executions')
      .update({
        status: 'cancelled',
        updated_at: new Date().toISOString()
      })
      .eq('id', executionId)
      .eq('user_id', user.id)
      .eq('status', 'scheduled')

    if (error) throw error

    await recordChange('campaign_execution', executionId, 'update', {
      fieldName: 'status',
      newValue: 'cancelled',
      description: 'Cancelled campaign execution'
    })
  }

}
