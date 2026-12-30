import { createServiceClient } from '@/utils/supabase/service'
import { directoryResult, matchesDirectory, nameSearch, pageSize, type DirectoryFilters } from './directory-contract'

export async function listUsers(filters: DirectoryFilters) {
  const { page = 1, limit = pageSize, sortBy = 'created_at', sortOrder = 'desc' } = filters
  const offset = (page - 1) * limit
  const ascending = sortOrder === 'asc'
  const query = createServiceClient().from('user_profiles')
    .select('user_id,full_name,first_name,last_name,role,account_status,created_at', { count: 'exact' })
  if (filters.search !== undefined) {
    // Each word must occur in a name field. Older profiles can have only split names.
    for (const word of nameSearch.parse(filters.search).split(/ +/)) {
      query.or(['full_name', 'first_name', 'last_name'].map(field => `${field}.ilike."%${word}%"`).join(','))
    }
  }
  if (filters.role) query.eq('role', filters.role)
  if (filters.status) query.eq('account_status', filters.status)
  const { data, count, error } = await query.order(sortBy, { ascending, nullsFirst: false })
    .order('user_id', { ascending }).range(offset, offset + limit - 1)
  if (error) throw Error('Directory unavailable')
  const result = directoryResult.parse({ users: data, total: count, page, limit })
  if (!matchesDirectory(result, filters)) throw Error('Directory does not match requested filters')
  return result
}
