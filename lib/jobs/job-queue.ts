import 'server-only'
import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { getAuthenticatedUser } from '@/lib/auth/middleware'
import { callerTables } from '@/lib/mailing-lists/paused-routes'
import { createClient } from '@/utils/supabase/service'
import { releaseBatchSlot } from '@/lib/system/batch-limits'
import { deferredJob, jobUnavailable } from './deferred-jobs'
import {
  type Job, type JobData, type JobMetadata, type JobRecord, type JobResult, type JobType,
  jobColumns, jobId, jobRecord, jobSummary, untouched,
} from './job-mappers'

export type {
  Job, JobData, JobMetadata, JobProgress, JobResult, JobStatus, JobType,
} from './job-mappers'

const table = 'background_jobs'
const ownerId = z.string().uuid()
type Access = { request: NextRequest; owner: string }

// Keep the original entry points closed for older callers. In particular,
// neither a delayed completion nor an age-based cleanup may erase evidence.
export const createJob: (
  type: JobType, data: JobData, userId: string, metadata?: JobMetadata,
) => Promise<never> = async type => {
  throw Error(deferredJob(type).error)
}

async function unavailable(): Promise<never> {
  throw Error(jobUnavailable.error)
}

export const startJob: (id: string) => Promise<never> = unavailable
export const updateJobProgress: (
  id: string, progress: number, message?: string, metadata?: Partial<JobMetadata>,
) => Promise<never> = unavailable
export const completeJob: (id: string, result: JobResult) => Promise<never> = unavailable
export const failJob: (id: string, error: string) => Promise<never> = unavailable
export const cleanupOldJobs: (maxAge?: number) => Promise<never> = unavailable
export const onJobUpdate: (id: string, callback: (job: Job) => void) => never = () => {
  throw Error(jobUnavailable.error)
}

export class JobAccessEnded extends Error {}

async function confirmOwner({ request, owner }: Access) {
  request.signal.throwIfAborted()
  const user = await getAuthenticatedUser(request)
  request.signal.throwIfAborted()
  if (!user || user.id !== owner) throw new JobAccessEnded()
}

function checkedRow(value: unknown, owner: string, id?: string) {
  const row = jobRecord.safeParse(value)
  if (!row.success || row.data.user_id !== owner || (id && row.data.id !== id)) {
    throw Error('Job unavailable')
  }
  return row.data
}

// The public projection omits errors and results. Check that both are null
// in the database before offering cancellation. Keep the final write guarded
// independently because another worker can still start or finish the job.
async function summaries(scope: Access, rows: JobRecord[], id?: string) {
  if (!rows.some(untouched)) return rows.map(row => jobSummary(row))
  const db = await callerTables(scope.request)
  let query = db.from(table).select(jobColumns, { count: 'exact' })
    .eq('user_id', scope.owner).eq('status', 'pending').eq('progress', 0)
    .is('started_at', null).is('completed_at', null).is('error', null).is('result', null)
  if (id) query = query.eq('id', id)
  const { data, count, error } = await query.abortSignal(scope.request.signal)
  if (error || !data || data.length !== count) throw Error('Job history unavailable')
  const pending = new Map<string, JobRecord>()
  for (const item of data) {
    const row = checkedRow(item, scope.owner, id)
    if (!untouched(row) || pending.has(row.id)) throw Error('Job history unavailable')
    pending.set(row.id, row)
  }
  await confirmOwner(scope)
  return rows.map(row => {
    const match = pending.get(row.id)
    return jobSummary(row, match?.created_at === row.created_at && match.type === row.type)
  })
}

// Use the same credential as withAuth and let table policies restrict reads.
// A failed or partial history must not look like an empty queue.
export async function getUserJobs(scope: Access) {
  const owner = ownerId.parse(scope.owner)
  const { request } = scope
  request.signal.throwIfAborted()
  const db = await callerTables(request)
  const { data, count, error } = await db.from(table).select(jobColumns, { count: 'exact' })
    .eq('user_id', owner).order('created_at', { ascending: false }).order('id').abortSignal(request.signal)
  if (error || !data || count !== data.length) throw Error('Job history unavailable')
  const items = data.map(row => checkedRow(row, owner))
  if (new Set(items.map(item => item.id)).size !== count) throw Error('Job history unavailable')
  await confirmOwner(scope)
  return summaries(scope, items)
}

async function ownedRow(id: string, scope: Access) {
  jobId.parse(id)
  const owner = ownerId.parse(scope.owner)
  const { request } = scope
  request.signal.throwIfAborted()
  const db = await callerTables(request)
  const { data, error } = await db.from(table).select(jobColumns)
    .eq('id', id).eq('user_id', owner).abortSignal(request.signal).maybeSingle()
  if (error) throw Error('Job unavailable')
  const row = data ? checkedRow(data, owner, id) : undefined
  await confirmOwner(scope)
  return row
}

export async function getJob(id: string, scope: Access) {
  const row = await ownedRow(id, scope)
  return row ? (await summaries(scope, [row], id))[0] : undefined
}

// The schema permits only a service write. Recheck the exact pending row in
// that write. Processing, cancellation and retries can race for the same row.
async function finishPending(row: JobRecord, status: 'failed' | 'cancelled', signal?: AbortSignal) {
  signal?.throwIfAborted()
  if (!untouched(row)) throw Error('Job already handled')
  const query = createClient().from(table).update({
    status, completed_at: new Date().toISOString(),
    ...(status === 'failed' ? { error: deferredJob(row.type).error } : {}),
  }).eq('id', row.id).eq('user_id', row.user_id).eq('type', row.type)
    .eq('created_at', row.created_at).eq('status', 'pending')
    .is('started_at', null).is('completed_at', null).eq('progress', 0)
    .is('error', null).is('result', null).select(jobColumns)
  const { data, error } = await (signal ? query.abortSignal(signal) : query).single()
  if (error || !data) throw Error('Job change unconfirmed')
  const saved = checkedRow(data, row.user_id, row.id)
  if (saved.type !== row.type || saved.created_at !== row.created_at || saved.status !== status ||
      saved.started_at !== null || saved.progress !== 0 || !saved.completed_at) throw Error('Job change unconfirmed')
  releaseBatchSlot(saved.user_id)
  signal?.throwIfAborted()
  return saved
}

export async function cancelJob(id: string, scope: Access) {
  const row = await ownedRow(id, scope)
  if (!row) return undefined
  const current = jobSummary(row)
  if (current.status === 'cancelled') return current
  return jobSummary(await finishPending(row, 'cancelled', scope.request.signal))
}

// A previously queued worker may still call this after a restart. Read only
// its identity and state. Never load a recipient list or run a processor.
export async function rejectQueuedJob(id: string) {
  jobId.parse(id)
  const { data, error } = await createClient().from(table).select(jobColumns)
    .eq('id', id).eq('status', 'pending').is('started_at', null).is('completed_at', null)
    .eq('progress', 0).is('error', null).is('result', null).maybeSingle()
  if (error) throw Error('Job unavailable')
  if (!data) return
  const row = jobRecord.safeParse(data)
  if (!row.success || row.data.id !== id) throw Error('Job unavailable')
  await finishPending(row.data, 'failed')
}
