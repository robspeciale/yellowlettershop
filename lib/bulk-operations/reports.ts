import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'

type Scope = { owner: string; db: SupabaseClient }
const id = z.string().uuid()
export const status = z.enum(['pending', 'processing', 'completed', 'failed', 'cancelled'])
const operation = z.object({
  id, user_id: id, status, created_at: z.string().datetime({ offset: true }),
  type: z.enum(['delete_records', 'update_fields', 'tag_assign', 'tag_remove', 'export_records',
    'deduplicate', 'validate_addresses', 'enrich_data']),
})
const selection = 'id,user_id,type,status,created_at'

// Older jobs reported attempted counts as successes and may contain recipient
// data in metadata and errors. Retain only an owner's recorded job status.
function summary(value: unknown, owner: string, jobId?: string) {
  const item = operation.parse(value)
  if (item.user_id !== owner || (jobId && item.id !== jobId)) throw Error('Job unavailable')
  return { id: item.id, type: item.type, status: item.status, created_at: item.created_at, verified: false as const }
}

export const page = z.object({
  offset: z.coerce.number().int().safe().nonnegative().default(0),
  limit: z.coerce.number().int().positive().max(1000).default(50),
  status: status.optional(),
}).strict().refine(params => Number.isSafeInteger(params.offset + params.limit))

export async function reports(scope: Scope, input: z.input<typeof page>) {
  const params = page.parse(input)
  let query = scope.db.from('bulk_operations').select(selection)
    .eq('user_id', id.parse(scope.owner))
  if (params.status) query = query.eq('status', params.status)
  const { data, error } = await query.order('created_at', { ascending: false }).order('id')
    .range(params.offset, params.offset + params.limit - 1)
  if (error || !data) throw Error('Jobs unavailable')
  return data.map(item => summary(item, scope.owner))
}

export async function report(scope: Scope, jobId: string) {
  const { data, error } = await scope.db.from('bulk_operations').select(selection)
    .eq('id', id.parse(jobId)).eq('user_id', id.parse(scope.owner)).maybeSingle()
  if (error) throw Error('Job unavailable')
  return data ? summary(data, scope.owner, jobId) : null
}

export async function cancelPending(scope: Scope, jobId: string) {
  const { data, error } = await scope.db.from('bulk_operations')
    .update({ status: 'cancelled', completed_at: new Date().toISOString() })
    .eq('id', id.parse(jobId)).eq('user_id', id.parse(scope.owner)).eq('status', 'pending')
    .select(selection).single()
  if (error || !data || data.status !== 'cancelled') throw Error('Cancellation unconfirmed')
  return summary(data, scope.owner, jobId)
}
