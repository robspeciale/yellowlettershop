import { z } from 'zod'
import { id, when } from './history-contract'

export const roles = z.enum(['user', 'admin', 'super_admin'])
export const statuses = z.enum(['active', 'suspended', 'banned'])
export const pageSize = 25

// Quoted filters keep periods, commas and parentheses literal. Omit wildcard
// and escape characters so a search cannot accidentally match every profile.
export const nameSearch = z.string().trim().min(1).max(100)
  .regex(/^[\p{L}\p{M}\p{N} .'’\-(),&]+$/u)
  .refine(value => value.split(/ +/).length <= 8)
const positive = z.string().regex(/^[1-9]\d{0,6}$/).transform(Number)
export const directoryFilters = z.object({
  search: nameSearch.optional(),
  role: roles.optional(),
  status: statuses.optional(),
  sortBy: z.enum(['created_at', 'full_name']).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  page: positive.optional(),
  limit: positive.pipe(z.number().max(100)).optional(),
}).strict()
export type DirectoryFilters = z.infer<typeof directoryFilters>

const profile = z.object({
  user_id: id,
  full_name: z.string().nullable(),
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  role: roles,
  account_status: statuses.nullable(),
  created_at: when.nullable(),
}).strict()
export type DirectoryProfile = z.infer<typeof profile>

export const directoryResult = z.object({
  users: z.array(profile).max(100),
  total: z.number().int().nonnegative().safe(),
  page: z.number().int().min(1).max(9999999),
  limit: z.number().int().min(1).max(100),
}).strict().refine(({ users, total, page, limit }) =>
  users.length === Math.max(0, Math.min(limit, total - (page - 1) * limit)) &&
  new Set(users.map(user => user.user_id)).size === users.length)

export function matchesDirectory(result: z.infer<typeof directoryResult>, filters: DirectoryFilters) {
  const words = filters.search?.toLowerCase().split(/ +/) ?? []
  return result.page === (filters.page ?? 1) && result.limit === (filters.limit ?? pageSize) &&
    result.users.every(user => (!filters.role || user.role === filters.role) &&
      (!filters.status || user.account_status === filters.status) &&
      words.every(word => [user.full_name, user.first_name, user.last_name]
        .some(name => name?.toLowerCase().includes(word))))
}
