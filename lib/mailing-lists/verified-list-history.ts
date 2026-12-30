import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { historyHold } from './list-recovery'

const key = z.string().uuid()
const version = z.object({
  mailing_list_id: key,
  version_number: z.number().int().positive().safe(),
  created_at: z.string().datetime({ offset: true }),
  record_count: z.number().int().nonnegative().safe(),
  mailing_lists: z.object({ id: key, created_by: key, is_active: z.literal(true) }),
})
export type VersionSummary = Pick<z.infer<typeof version>, 'version_number' | 'created_at' | 'record_count'>

export type VersionScope = { owner: string; db: SupabaseClient; signal: AbortSignal }

// The current customer's own session and table rules must both permit the
// read. A version is a label and a recorded count, never evidence of a backup.
export async function getListVersionHistory(listId: string, scope?: VersionScope): Promise<VersionSummary[]> {
  if (!scope || !key.safeParse(scope.owner).success || !key.safeParse(listId).success) {
    throw Error(historyHold.code)
  }
  const { owner, db, signal } = scope
  try {
    signal.throwIfAborted()
    const { data, error, count } = await db.from('mailing_list_versions').select(
      'mailing_list_id,version_number,created_at,record_count,mailing_lists!inner(id,created_by,is_active)',
      { count: 'exact' },
    ).eq('mailing_list_id', listId).eq('mailing_lists.created_by', owner).eq('mailing_lists.is_active', true)
      .order('version_number', { ascending: false }).abortSignal(signal)
    signal.throwIfAborted()
    if (error || !data?.length || data.length !== count) throw Error(historyHold.code)
    const versions = version.array().parse(data)
    if (versions.some((item, index) => item.mailing_list_id !== listId || item.mailing_lists.id !== listId ||
      item.mailing_lists.created_by !== owner || item.version_number !== versions.length - index)) {
      throw Error(historyHold.code)
    }
    return versions.map(({ version_number, created_at, record_count }) => ({ version_number, created_at, record_count }))
  } catch {
    throw Error(historyHold.code)
  }
}
