// =================================================================================
// Tag System Utilities
// =================================================================================
// Comprehensive utilities for working with the enhanced tag system

import { Tag, TagCategory, RecordTag, TagCategoryConfig } from '@/types/supabase';
import { blockListChange } from '@/lib/mailing-lists/list-recovery'
import { createSupabaseServerClient } from '@/lib/supabase/server';

// =================================================================================
// System Tag Constants
// =================================================================================

export const SYSTEM_TAG_NAMES = {
  LIST_NAME: 'List Name',
  SOURCE: 'Source',
  QUALITY_SCORE: 'Quality Score',
  CAMPAIGN_TARGET: 'Campaign Target',
} as const;

export const TAG_CATEGORIES = {
  SYSTEM: 'system',
  LIST_MANAGEMENT: 'list_management',
  DEMOGRAPHICS: 'demographics',
  GEOGRAPHY: 'geography',
  CAMPAIGN: 'campaign',
  CUSTOM: 'custom',
} as const;

export const TAG_VISIBILITY = {
  PUBLIC: 'public',
  PRIVATE: 'private',
  SYSTEM: 'system',
} as const;

// =================================================================================
// Tag Retrieval Functions
// =================================================================================

/**
 * Get all tags available to a user (including system tags)
 */
export async function getUserTags(userId: string, teamId?: string): Promise<Tag[]> {
  const supabase = await createSupabaseServerClient();
  
  const { data, error } = await supabase
    .from('tags')
    .select('*')
    .or(`is_system.eq.true,user_id.eq.${userId},team_id.eq.${teamId || 'null'}`)
    .order('is_system', { ascending: false })
    .order('sort_order')
    .order('name');

  if (error) {
    console.error('Error fetching user tags:', error);
    return [];
  }

  return data || [];
}

/**
 * Get system tags only
 */
export async function getSystemTags(): Promise<Tag[]> {
  const supabase = await createSupabaseServerClient();
  
  const { data, error } = await supabase
    .from('tags')
    .select('*')
    .eq('is_system', true)
    .order('sort_order')
    .order('name');

  if (error) {
    console.error('Error fetching system tags:', error);
    return [];
  }

  return data || [];
}

/**
 * Get a system tag by name
 */
export async function getSystemTagByName(tagName: string): Promise<Tag | null> {
  const supabase = await createSupabaseServerClient();
  
  const { data, error } = await supabase
    .from('tags')
    .select('*')
    .eq('is_system', true)
    .eq('name', tagName)
    .single();

  if (error) {
    console.error(`Error fetching system tag "${tagName}":`, error);
    return null;
  }

  return data;
}

/**
 * Get tags by category
 */
export async function getTagsByCategory(
  category: TagCategory,
  userId?: string,
  teamId?: string
): Promise<Tag[]> {
  const supabase = await createSupabaseServerClient();
  
  let query = supabase
    .from('tags')
    .select('*')
    .eq('category', category);

  if (category !== 'system') {
    // For non-system categories, filter by user/team
    query = query.or(`user_id.eq.${userId || 'null'},team_id.eq.${teamId || 'null'}`);
  }

  const { data, error } = await query
    .order('is_system', { ascending: false })
    .order('sort_order')
    .order('name');

  if (error) {
    console.error(`Error fetching tags for category "${category}":`, error);
    return [];
  }

  return data || [];
}

// =================================================================================
// Tag Creation Functions
// =================================================================================

/**
 * Create a new tag
 */
export async function createTag(tagData: {
  name: string;
  description?: string;
  category?: TagCategory;
  color?: string;
  visibility?: 'public' | 'private';
  userId?: string;
  teamId?: string;
  parentTagId?: string;
  sortOrder?: number;
  metadata?: Record<string, unknown>;
}): Promise<Tag | null> {
  const supabase = await createSupabaseServerClient();

  const insertData = {
    name: tagData.name,
    description: tagData.description,
    category: tagData.category || 'custom',
    color: tagData.color || '#6B7280',
    visibility: tagData.visibility || 'public',
    user_id: tagData.userId,
    team_id: tagData.teamId,
    parent_tag_id: tagData.parentTagId,
    sort_order: tagData.sortOrder || 0,
    metadata: tagData.metadata || {},
    is_system: false,
  };

  const { data, error } = await supabase
    .from('tags')
    .insert([insertData])
    .select()
    .single();

  if (error) {
    console.error('Error creating tag:', error);
    return null;
  }

  return data;
}

/**
 * Create a system tag (admin only)
 */
export async function createSystemTag(tagData: {
  name: string;
  description?: string;
  category: TagCategory;
  color?: string;
  sortOrder?: number;
  metadata?: Record<string, unknown>;
}): Promise<Tag | null> {
  const supabase = await createSupabaseServerClient();

  const insertData = {
    name: tagData.name,
    description: tagData.description,
    category: tagData.category,
    color: tagData.color || '#10B981',
    visibility: 'system' as const,
    is_system: true,
    sort_order: tagData.sortOrder || 0,
    metadata: tagData.metadata || {},
    user_id: null,
    team_id: null,
    parent_tag_id: null,
  };

  const { data, error } = await supabase
    .from('tags')
    .insert([insertData])
    .select()
    .single();

  if (error) {
    console.error('Error creating system tag:', error);
    return null;
  }

  return data;
}

// =================================================================================
// Record Tag Functions
// =================================================================================

// The baseline has list tags only. Do not mutate recipients through an unverified tag store.
export const assignTagToRecord: (
  recordId: string,
  tagId: string,
  tagValue?: string,
  assignedBy?: string,
  metadata?: Record<string, unknown>
) => Promise<RecordTag | null> = blockListChange

export const removeTagFromRecord: (recordId: string, tagId: string) => Promise<boolean> = blockListChange

/**
 * Get all tags for a record
 */
export async function getRecordTags(recordId: string): Promise<RecordTag[]> {
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from('record_tags')
    .select(`
      *,
      tag:tags(*)
    `)
    .eq('record_id', recordId)
    .order('tag.is_system', { ascending: false })
    .order('tag.sort_order')
    .order('tag.name');

  if (error) {
    console.error('Error fetching record tags:', error);
    return [];
  }

  return data || [];
}

export const updateRecordTagValue: (
  recordId: string,
  tagId: string,
  newValue: string,
  metadata?: Record<string, unknown>
) => Promise<boolean> = blockListChange

// =================================================================================
// System Tag Management
// =================================================================================

export const ensureRequiredTagsForRecord: (
  recordId: string,
  listName: string,
  assignedBy?: string
) => Promise<boolean> = blockListChange

export const bulkAssignTagToRecords: (
  recordIds: string[],
  tagId: string,
  tagValue?: string,
  assignedBy?: string
) => Promise<boolean> = blockListChange

// =================================================================================
// Tag Analytics
// =================================================================================

/**
 * Get tag usage statistics
 */
export async function getTagUsageStats(tagId?: string, userId?: string, teamId?: string) {
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from('tag_usage_stats')
    .select('*');

  if (tagId) {
    query = query.eq('id', tagId);
  } else {
    // Filter by user/team if no specific tag
    query = query.or(`is_system.eq.true,user_id.eq.${userId || 'null'},team_id.eq.${teamId || 'null'}`);
  }

  const { data, error } = await query.order('usage_count', { ascending: false });

  if (error) {
    console.error('Error fetching tag usage stats:', error);
    return [];
  }

  return data || [];
}

// =================================================================================
// Tag Categories
// =================================================================================

/**
 * Get all tag categories
 */
export async function getTagCategories(): Promise<TagCategoryConfig[]> {
  const supabase = await createSupabaseServerClient();

  const { data, error } = await supabase
    .from('tag_categories')
    .select('*')
    .order('sort_order')
    .order('name');

  if (error) {
    console.error('Error fetching tag categories:', error);
    return [];
  }

  return data || [];
}

// =================================================================================
// Utility Functions
// =================================================================================

/**
 * Generate a color for a new tag based on category
 */
export function getDefaultColorForCategory(category: TagCategory): string {
  const colorMap: Record<TagCategory, string> = {
    system: '#10B981',     // Green
    list_management: '#3B82F6',  // Blue
    demographics: '#F59E0B',     // Orange
    geography: '#EF4444',        // Red
    campaign: '#8B5CF6',         // Purple
    custom: '#6B7280',           // Gray
  };

  return colorMap[category] || colorMap.custom;
}

/**
 * Validate tag name (check for duplicates, reserved names, etc.)
 */
export async function validateTagName(
  name: string,
  userId?: string,
  teamId?: string,
  excludeTagId?: string
): Promise<{ valid: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();

  // Check for system tags with same name
  let query = supabase
    .from('tags')
    .select('id')
    .eq('name', name);

  if (excludeTagId) {
    query = query.neq('id', excludeTagId);
  }

  // Check system tags first
  const systemQuery = await query.eq('is_system', true);
  if (systemQuery.data && systemQuery.data.length > 0) {
    return { valid: false, error: 'A system tag with this name already exists' };
  }

  // Check user/team tags
  const userQuery = await query
    .eq('is_system', false)
    .or(`user_id.eq.${userId || 'null'},team_id.eq.${teamId || 'null'}`);

  if (userQuery.data && userQuery.data.length > 0) {
    return { valid: false, error: 'A tag with this name already exists in your workspace' };
  }

  return { valid: true };
}

/**
 * Search tags by name
 */
export async function searchTags(
  query: string,
  userId?: string,
  teamId?: string,
  category?: TagCategory
): Promise<Tag[]> {
  const supabase = await createSupabaseServerClient();

  let dbQuery = supabase
    .from('tags')
    .select('*')
    .or(`name.ilike.%${query}%,description.ilike.%${query}%`)
    .or(`is_system.eq.true,user_id.eq.${userId || 'null'},team_id.eq.${teamId || 'null'}`);

  if (category) {
    dbQuery = dbQuery.eq('category', category);
  }

  const { data, error } = await dbQuery
    .order('is_system', { ascending: false })
    .order('sort_order')
    .order('name')
    .limit(50);

  if (error) {
    console.error('Error searching tags:', error);
    return [];
  }

  return data || [];
}