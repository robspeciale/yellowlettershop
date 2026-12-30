/**
 * Tag-Based Query Optimization Service
 * Provides optimized functions for tag-based database operations
 */

import { blockListChange } from '@/lib/mailing-lists/list-recovery'
import { createSupabaseServerClient } from '@/lib/supabase/server'

export interface TagUsageStats {
  tag_name: string
  usage_count: number
  percentage: number
}

export interface TagSearchOptions {
  mailingListId?: string
  requiredTags?: string[]
  optionalTags?: string[]
  excludedTags?: string[]
  limit?: number
  offset?: number
}

export interface TaggedRecord {
  id: string
  firstName: string
  lastName: string
  email: string
  phone: string
  tags: string[]
  completeness_score: number
}

export interface UntaggedRecord {
  id: string
  firstName: string
  lastName: string
  email: string
  mailing_list_id: string
}

/**
 * Get tag usage statistics for a user
 */
export async function getTagUsageStats(userId: string): Promise<TagUsageStats[]> {
  const supabase = await createSupabaseServerClient()
  
  const { data, error } = await supabase.rpc('get_tag_usage_stats', {
    p_user_id: userId
  })

  if (error) {
    console.error('Error fetching tag usage stats:', error)
    throw new Error('Failed to fetch tag usage statistics')
  }

  return data || []
}

/**
 * Search records by tags using optimized database function
 */
export async function searchRecordsByTags(
  userId: string,
  options: TagSearchOptions = {}
): Promise<TaggedRecord[]> {
  const supabase = await createSupabaseServerClient()
  
  const {
    mailingListId,
    requiredTags,
    optionalTags,
    excludedTags,
    limit = 100,
    offset = 0
  } = options

  const { data, error } = await supabase.rpc('search_records_by_tags', {
    p_user_id: userId,
    p_mailing_list_id: mailingListId || null,
    p_required_tags: requiredTags || null,
    p_optional_tags: optionalTags || null,
    p_excluded_tags: excludedTags || null,
    p_limit: limit,
    p_offset: offset
  })

  if (error) {
    console.error('Error searching records by tags:', error)
    throw new Error('Failed to search records by tags')
  }

  return (data || []).map((record: Omit<TaggedRecord, 'tags'> & { tags: string | string[] | null }) => ({
    ...record,
    tags: record.tags ? (Array.isArray(record.tags) ? record.tags : JSON.parse(record.tags)) : []
  }))
}

/**
 * Get untagged records for cleanup operations
 */
export async function getUntaggedRecords(
  userId: string,
  mailingListId?: string,
  limit: number = 100
): Promise<UntaggedRecord[]> {
  const supabase = await createSupabaseServerClient()
  
  const { data, error } = await supabase.rpc('get_untagged_records', {
    p_user_id: userId,
    p_mailing_list_id: mailingListId || null,
    p_limit: limit
  })

  if (error) {
    console.error('Error fetching untagged records:', error)
    throw new Error('Failed to fetch untagged records')
  }

  return data || []
}

// The baseline has list tags only. Do not mutate recipients through an unverified tag store.
export const bulkAddTags: (
  recordIds: string[],
  tagsToAdd: string[],
  userId: string
) => Promise<{ success: boolean; updatedCount: number }> = blockListChange

export const bulkRemoveTags: (
  recordIds: string[],
  tagsToRemove: string[],
  userId: string
) => Promise<{ success: boolean; updatedCount: number }> = blockListChange

/**
 * Get records by specific tag with pagination
 */
export async function getRecordsByTag(
  userId: string,
  tag: string,
  mailingListId?: string,
  limit: number = 50,
  offset: number = 0
): Promise<{ records: TaggedRecord[]; total: number }> {
  const supabase = await createSupabaseServerClient()
  
  let query = supabase
    .from('mailing_list_records')
    .select(`
      id,
      firstName,
      lastName,
      email,
      phone,
      tags,
      additional_data
    `, { count: 'exact' })
    .eq('user_id', userId)
    .contains('tags', [tag])
    .range(offset, offset + limit - 1)
    .order('created_at', { ascending: false })

  if (mailingListId) {
    query = query.eq('mailing_list_id', mailingListId)
  }

  const { data, error, count } = await query

  if (error) {
    throw new Error('Failed to fetch records by tag')
  }

  const records = (data || []).map(record => ({
    id: record.id,
    firstName: record.firstName || '',
    lastName: record.lastName || '',
    email: record.email || '',
    phone: record.phone || '',
    tags: record.tags || [],
    completeness_score: record.additional_data?.completeness_score || 0
  }))

  return {
    records,
    total: count || 0
  }
}

/**
 * Get most popular tags for a user
 */
export async function getPopularTags(
  userId: string,
  limit: number = 20
): Promise<TagUsageStats[]> {
  const stats = await getTagUsageStats(userId)
  return stats.slice(0, limit)
}

/**
 * Get tag suggestions based on existing tags
 */
export async function getTagSuggestions(
  userId: string,
  partialTag: string,
  limit: number = 10
): Promise<string[]> {
  const supabase = await createSupabaseServerClient()
  
  // Get all unique tags for the user
  const { data, error } = await supabase
    .from('mailing_list_records')
    .select('tags')
    .eq('user_id', userId)
    .not('tags', 'is', null)

  if (error) {
    throw new Error('Failed to fetch tag suggestions')
  }

  // Extract and filter tags
  const allTags = new Set<string>()
  data?.forEach(record => {
    if (record.tags && Array.isArray(record.tags)) {
      record.tags.forEach(tag => {
        if (typeof tag === 'string' && tag.toLowerCase().includes(partialTag.toLowerCase())) {
          allTags.add(tag)
        }
      })
    }
  })

  return Array.from(allTags).slice(0, limit)
}

export const cleanupUnusedTags: (userId: string) => Promise<{
  removedTags: string[]
  affectedRecords: number
}> = blockListChange
